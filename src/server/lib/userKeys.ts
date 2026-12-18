import fs from "node:fs";
import path from "node:path";
import type { Request } from "express";
import type {
  ByokPreferences,
  ByokProviderId,
  ByokProviderStatus,
  ByokStatusResponse,
  ProviderId,
} from "../../shared/types.js";
import { SESSIONS_DIR } from "../config.js";
import { BYOK_PROVIDER_META } from "./providers/registry.js";
import type { UserCredential, UserKeyMap } from "./providers/client.js";
import { decryptSecret, encryptSecret, isEncryptionConfigured } from "./secretBox.js";

interface StoredKeyEntry {
  encrypted: Record<string, string>;
  model: string;
  updatedAt: string;
}

interface StoredFile {
  _version: 2;
  _keys: Partial<Record<ByokProviderId, StoredKeyEntry>>;
  _prefs: ByokPreferences;
}

function fileFor(sessionId: string): string {
  return path.join(SESSIONS_DIR, sessionId, "api-keys.json");
}

function defaultStore(): StoredFile {
  return {
    _version: 2,
    _keys: {},
    _prefs: { preferredProvider: "", fallbackToServer: true },
  };
}

function readStore(sessionId: string): StoredFile {
  const f = fileFor(sessionId);
  if (!fs.existsSync(f)) return defaultStore();
  try {
    const raw = JSON.parse(fs.readFileSync(f, "utf8")) as Partial<StoredFile> & Record<string, unknown>;
    if (raw._version === 2 || raw._keys || raw._prefs) {
      return {
        _version: 2,
        _keys: raw._keys ?? {},
        _prefs: {
          preferredProvider: raw._prefs?.preferredProvider ?? "",
          fallbackToServer: raw._prefs?.fallbackToServer !== false,
        },
      };
    }
    return defaultStore();
  } catch {
    return defaultStore();
  }
}

function writeStore(sessionId: string, store: StoredFile): void {
  const f = fileFor(sessionId);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(store, null, 2), { encoding: "utf8", mode: 0o600 });
}

function mask(val: string): string {
  return val.length > 4 ? `••••${val.slice(-4)}` : "••••";
}

export function isByokProvider(id: string): id is ByokProviderId {
  return id in BYOK_PROVIDER_META;
}

export function getByokStatus(sessionId: string): ByokStatusResponse {
  const store = readStore(sessionId);
  const providers = {} as Record<ByokProviderId, ByokProviderStatus>;
  let savedCount = 0;

  for (const [id, meta] of Object.entries(BYOK_PROVIDER_META) as [ByokProviderId, (typeof BYOK_PROVIDER_META)[ByokProviderId]][]) {
    const entry = store._keys[id];
    if (!entry) {
      providers[id] = { ...meta, saved: false, hint: null, decryptError: false, model: "", updatedAt: null };
      continue;
    }
    savedCount++;
    const hintKey = id === "cloudflare" ? "apiToken" : meta.fields[0].key;
    let hint: string | null = null;
    let decryptError = false;
    try {
      hint = mask(decryptSecret(entry.encrypted[hintKey]));
    } catch {
      decryptError = true;
    }
    providers[id] = {
      ...meta,
      saved: true,
      hint,
      decryptError,
      model: entry.model || "",
      updatedAt: entry.updatedAt || null,
    };
  }

  return {
    configured: isEncryptionConfigured(),
    savedCount,
    preferences: store._prefs,
    providers,
  };
}

export function saveByokKey(sessionId: string, provider: ByokProviderId, payload: UserCredential): void {
  if (!isEncryptionConfigured()) {
    throw new Error("KEY_ENCRYPTION_SECRET belum diset di .env server.");
  }
  const meta = BYOK_PROVIDER_META[provider];
  const encrypted: Record<string, string> = {};
  for (const field of meta.fields) {
    const val = (payload[field.key] ?? "").trim();
    if (!val) throw new Error(`Field "${field.label}" untuk ${meta.label} wajib diisi.`);
    encrypted[field.key] = encryptSecret(val);
  }
  const store = readStore(sessionId);
  store._keys[provider] = {
    encrypted,
    model: (payload.model ?? "").trim().slice(0, 120),
    updatedAt: new Date().toISOString(),
  };
  writeStore(sessionId, store);
}

export function removeByokKey(sessionId: string, provider: ByokProviderId): boolean {
  const store = readStore(sessionId);
  if (!store._keys[provider]) return false;
  delete store._keys[provider];
  if (store._prefs.preferredProvider === provider) {
    store._prefs.preferredProvider = "";
  }
  writeStore(sessionId, store);
  return true;
}

export function clearAllByokKeys(sessionId: string): number {
  const store = readStore(sessionId);
  const count = Object.keys(store._keys).length;
  store._keys = {};
  store._prefs.preferredProvider = "";
  writeStore(sessionId, store);
  return count;
}

export function updateByokPreferences(sessionId: string, patch: Partial<ByokPreferences>): ByokPreferences {
  const store = readStore(sessionId);
  if ("preferredProvider" in patch) {
    const pp = String(patch.preferredProvider ?? "").trim();
    if (pp && !isByokProvider(pp) && pp !== "ollama") {
      throw new Error(`Provider "${pp}" tidak dikenal.`);
    }
    store._prefs.preferredProvider = pp as ProviderId | "";
  }
  if ("fallbackToServer" in patch) {
    store._prefs.fallbackToServer = !!patch.fallbackToServer;
  }
  writeStore(sessionId, store);
  return store._prefs;
}

export function getDecryptedKeys(sessionId: string): UserKeyMap {
  if (!isEncryptionConfigured()) return {};
  const store = readStore(sessionId);
  const out: UserKeyMap = {};
  for (const [id, entry] of Object.entries(store._keys) as [ByokProviderId, StoredKeyEntry][]) {
    if (!entry?.encrypted) continue;
    try {
      const cred: UserCredential = {};
      for (const field of BYOK_PROVIDER_META[id].fields) {
        cred[field.key] = decryptSecret(entry.encrypted[field.key]);
      }
      if (entry.model) cred.model = entry.model;
      out[id] = cred;
    } catch {
      // Skip unreadable entry if encryption secret rotated
    }
  }
  return out;
}

export function getRequestKeyContext(req: Request): {
  sessionId: string | null;
  userKeys: UserKeyMap;
  preferences: ByokPreferences;
} {
  if (!req.sessionConfigured || !req.sessionId) {
    return { sessionId: null, userKeys: {}, preferences: { preferredProvider: "", fallbackToServer: true } };
  }
  return {
    sessionId: req.sessionId,
    userKeys: getDecryptedKeys(req.sessionId),
    preferences: readStore(req.sessionId)._prefs,
  };
}
