/**
 * Per-browser-session storage for "Bring Your Own API Key" (BYOK).
 *
 * Isolation: keyed by req.sessionId (signed httpOnly cookie, session.js).
 * Secrecy: every credential field is encrypted with AES-256-GCM (secretBox.js)
 * before writing to data/sessions/<sessionId>/api-keys.json. Decrypted values
 * exist only in memory during a single upstream request and are never logged
 * or sent back to the browser.
 *
 * Ergonomics & preferences:
 * - Each provider supports an optional custom `model` override (plaintext).
 * - Users can choose a `preferredProvider` (tried first, still falls back!)
 *   and toggle `fallbackToServer` (default true) without unlocking Dev Mode.
 */

const fs = require("fs");
const path = require("path");
const secretBox = require("./secretBox");

const SESSIONS_DIR = path.join(__dirname, "..", "..", "data", "sessions");

const PROVIDER_META = {
  groq: {
    label: "Groq",
    docsUrl: "https://console.groq.com/keys",
    defaultModel: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "gsk_..." }],
    freeTier: "Gratis, sangat cepat",
  },
  cerebras: {
    label: "Cerebras",
    docsUrl: "https://cloud.cerebras.ai",
    defaultModel: process.env.CEREBRAS_MODEL || "gpt-oss-120b",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "csk-..." }],
    freeTier: "Gratis, inferensi kilat",
  },
  gemini: {
    label: "Google Gemini",
    docsUrl: "https://aistudio.google.com/apikey",
    defaultModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "AIza..." }],
    freeTier: "Gratis, Bahasa Indonesia bagus",
  },
  openrouter: {
    label: "OpenRouter",
    docsUrl: "https://openrouter.ai/keys",
    defaultModel: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.1-8b-instruct:free",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "sk-or-..." }],
    freeTier: "Banyak model :free",
  },
  mistral: {
    label: "Mistral",
    docsUrl: "https://console.mistral.ai/api-keys",
    defaultModel: process.env.MISTRAL_MODEL || "mistral-small-latest",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "..." }],
    freeTier: "Tier eksperimen gratis",
  },
  nvidia: {
    label: "NVIDIA NIM",
    docsUrl: "https://build.nvidia.com",
    defaultModel: process.env.NVIDIA_MODEL || "nvidia/nvidia-nemotron-nano-9b-v2",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "nvapi-..." }],
    freeTier: "Free trial API catalog",
  },
  deepseek: {
    label: "DeepSeek",
    docsUrl: "https://platform.deepseek.com/api_keys",
    defaultModel: process.env.DEEPSEEK_MODEL || "deepseek-v4-flash",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "sk-..." }],
    freeTier: "Pay-as-you-go murah",
  },
  huggingface: {
    label: "Hugging Face",
    docsUrl: "https://huggingface.co/settings/tokens",
    defaultModel: process.env.HF_MODEL || "openai/gpt-oss-120b",
    fields: [{ key: "apiKey", label: "Access Token", type: "password", placeholder: "hf_..." }],
    freeTier: "Kredit bulanan gratis",
  },
  cloudflare: {
    label: "Cloudflare Workers AI",
    docsUrl: "https://dash.cloudflare.com/profile/api-tokens",
    defaultModel: process.env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.1-8b-instruct",
    fields: [
      { key: "accountId", label: "Account ID", type: "text", placeholder: "32-char hex" },
      { key: "apiToken", label: "API Token", type: "password", placeholder: "..." },
    ],
    freeTier: "10K neuron/hari (reset harian)",
  },
  "ollama-cloud": {
    label: "Ollama Cloud",
    docsUrl: "https://ollama.com/settings/api-keys",
    defaultModel: process.env.OLLAMA_CLOUD_MODEL || "llama3.3",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "..." }],
    freeTier: "Reset tiap 5 jam / 7 hari",
  },
};

const PROVIDER_FIELDS = Object.fromEntries(
  Object.entries(PROVIDER_META).map(([k, v]) => [k, v.fields.map((f) => f.key)])
);

function isConfigured() {
  return secretBox.isConfigured();
}

function fileFor(sessionId) {
  return path.join(SESSIONS_DIR, sessionId, "api-keys.json");
}

function readRaw(sessionId) {
  if (!sessionId) return {};
  const f = fileFor(sessionId);
  if (!fs.existsSync(f)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(f, "utf-8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeRaw(sessionId, obj) {
  const dir = path.dirname(fileFor(sessionId));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fileFor(sessionId), JSON.stringify(obj, null, 2), { encoding: "utf-8", mode: 0o600 });
}

function maskValue(val) {
  if (!val) return "••••";
  return val.length > 4 ? `••••${val.slice(-4)}` : "••••";
}

function normalizeStore(raw) {
  // Backwards-compatible with v1 flat format ({ groq: { apiKey: enc } }).
  if (raw && (raw._version === 2 || raw._keys || raw._prefs)) {
    return {
      _version: 2,
      _keys: raw._keys && typeof raw._keys === "object" ? { ...raw._keys } : {},
      _prefs: {
        preferredProvider: raw._prefs?.preferredProvider || "",
        fallbackToServer: raw._prefs?.fallbackToServer !== false,
      },
    };
  }
  const keys = {};
  for (const [k, v] of Object.entries(raw || {})) {
    if (PROVIDER_FIELDS[k] && v && typeof v === "object") {
      keys[k] = v;
    }
  }
  return {
    _version: 2,
    _keys: keys,
    _prefs: {
      preferredProvider: "",
      fallbackToServer: true,
    },
  };
}

function getPreferences(sessionId) {
  const store = normalizeStore(readRaw(sessionId));
  return store._prefs;
}

function setPreferences(sessionId, patch = {}) {
  const store = normalizeStore(readRaw(sessionId));
  if (Object.prototype.hasOwnProperty.call(patch, "preferredProvider")) {
    const pp = String(patch.preferredProvider || "").trim();
    if (pp && !PROVIDER_META[pp] && pp !== "ollama") {
      throw new Error(`Provider "${pp}" tidak dikenal.`);
    }
    store._prefs.preferredProvider = pp;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "fallbackToServer")) {
    store._prefs.fallbackToServer = !!patch.fallbackToServer;
  }
  writeRaw(sessionId, store);
  return store._prefs;
}

function getStatus(sessionId) {
  const store = normalizeStore(readRaw(sessionId));
  const providers = {};
  let savedCount = 0;

  for (const [name, meta] of Object.entries(PROVIDER_META)) {
    const entry = store._keys[name];
    if (entry && entry.encrypted) {
      savedCount++;
      const hintField = name === "cloudflare" ? "apiToken" : meta.fields[0].key;
      let hint = null;
      let decryptError = false;
      try {
        hint = maskValue(secretBox.decrypt(entry.encrypted[hintField]));
      } catch {
        decryptError = true;
      }
      providers[name] = {
        ...meta,
        name,
        saved: true,
        hint,
        decryptError,
        model: entry.model || "",
        updatedAt: entry.updatedAt || null,
      };
    } else if (entry && typeof entry === "object") {
      // Legacy v1 entry shape
      savedCount++;
      const hintField = name === "cloudflare" ? "apiToken" : meta.fields[0].key;
      let hint = null;
      let decryptError = false;
      try {
        hint = maskValue(secretBox.decrypt(entry[hintField]));
      } catch {
        decryptError = true;
      }
      providers[name] = {
        ...meta,
        name,
        saved: true,
        hint,
        decryptError,
        model: entry.model || "",
        updatedAt: null,
      };
    } else {
      providers[name] = {
        ...meta,
        name,
        saved: false,
        hint: null,
        decryptError: false,
        model: "",
        updatedAt: null,
      };
    }
  }

  return {
    configured: isConfigured(),
    savedCount,
    preferences: store._prefs,
    providers,
  };
}

function setKey(sessionId, provider, values) {
  if (!isConfigured()) {
    throw new Error(
      "KEY_ENCRYPTION_SECRET belum diset di server — fitur API key sendiri belum bisa dipakai. Lihat .env.example."
    );
  }
  const fields = PROVIDER_FIELDS[provider];
  if (!fields) throw new Error(`Provider "${provider}" tidak dikenal.`);

  const encrypted = {};
  for (const field of fields) {
    const v = values && values[field] != null ? String(values[field]).trim() : "";
    if (!v) throw new Error(`Field "${field}" untuk ${provider} tidak boleh kosong.`);
    encrypted[field] = secretBox.encrypt(v);
  }

  const model = values && values.model != null ? String(values.model).trim().slice(0, 120) : "";

  const store = normalizeStore(readRaw(sessionId));
  store._keys[provider] = {
    encrypted,
    model,
    updatedAt: new Date().toISOString(),
  };
  writeRaw(sessionId, store);
}

function removeKey(sessionId, provider) {
  const store = normalizeStore(readRaw(sessionId));
  if (!store._keys[provider]) return false;
  delete store._keys[provider];
  if (store._prefs.preferredProvider === provider) {
    store._prefs.preferredProvider = "";
  }
  writeRaw(sessionId, store);
  return true;
}

function clearAll(sessionId) {
  const store = normalizeStore(readRaw(sessionId));
  const count = Object.keys(store._keys).length;
  store._keys = {};
  store._prefs.preferredProvider = "";
  writeRaw(sessionId, store);
  return count;
}

/** Decrypts saved keys into { [provider]: { ...fields, model } } for one request. */
function getDecrypted(sessionId) {
  if (!isConfigured() || !sessionId) return {};
  const store = normalizeStore(readRaw(sessionId));
  const out = {};

  for (const [provider, rawEntry] of Object.entries(store._keys)) {
    const fields = PROVIDER_FIELDS[provider];
    if (!fields || !rawEntry) continue;
    const encrypted = rawEntry.encrypted || rawEntry;
    try {
      const values = {};
      for (const field of fields) {
        values[field] = secretBox.decrypt(encrypted[field]);
      }
      if (rawEntry.model) values.model = rawEntry.model;
      out[provider] = values;
    } catch {
      // KEY_ENCRYPTION_SECRET rotated or tampered — skip gracefully.
    }
  }
  return out;
}

/** Helper passed into providers.js chat() / chatStream() */
function getRequestContext(req) {
  if (!req || !req.sessionConfigured || !req.sessionId) {
    return { sessionId: null, userKeys: {}, preferences: { preferredProvider: "", fallbackToServer: true } };
  }
  return {
    sessionId: req.sessionId,
    userKeys: getDecrypted(req.sessionId),
    preferences: getPreferences(req.sessionId),
  };
}

module.exports = {
  PROVIDER_META,
  PROVIDER_FIELDS,
  isConfigured,
  getStatus,
  getPreferences,
  setPreferences,
  setKey,
  removeKey,
  clearAll,
  getDecrypted,
  getRequestContext,
};
