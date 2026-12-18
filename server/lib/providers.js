// Multi-provider AI client with automatic fallback, BYOK routing, scoped
// circuit breaking, streaming support, and live key verification.
//
// All providers below expose an OpenAI-compatible /chat/completions endpoint.
// Fallback order: fastest/most generous free tiers first, local Ollama last.

"use strict";

const PROVIDERS = [
  {
    name: "groq",
    label: "Groq",
    baseURL: "https://api.groq.com/openai/v1",
    apiKey: process.env.GROQ_API_KEY,
    model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
  },
  {
    name: "cerebras",
    label: "Cerebras",
    baseURL: "https://api.cerebras.ai/v1",
    apiKey: process.env.CEREBRAS_API_KEY,
    model: process.env.CEREBRAS_MODEL || "gpt-oss-120b",
  },
  {
    name: "gemini",
    label: "Google Gemini",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  },
  {
    name: "openrouter",
    label: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.1-8b-instruct:free",
    extraHeaders: {
      "HTTP-Referer": process.env.APP_URL || "http://localhost:3000",
      "X-Title": "Compos Mentis OSCE Simulator",
    },
  },
  {
    name: "mistral",
    label: "Mistral",
    baseURL: "https://api.mistral.ai/v1",
    apiKey: process.env.MISTRAL_API_KEY,
    model: process.env.MISTRAL_MODEL || "mistral-small-latest",
  },
  {
    name: "nvidia",
    label: "NVIDIA NIM",
    baseURL: "https://integrate.api.nvidia.com/v1",
    apiKey: process.env.NVIDIA_API_KEY,
    model: process.env.NVIDIA_MODEL || "nvidia/nvidia-nemotron-nano-9b-v2",
  },
  {
    name: "deepseek",
    label: "DeepSeek",
    baseURL: "https://api.deepseek.com/v1",
    apiKey: process.env.DEEPSEEK_API_KEY,
    model: process.env.DEEPSEEK_MODEL || "deepseek-v4-flash",
  },
  {
    name: "huggingface",
    label: "Hugging Face",
    baseURL: "https://router.huggingface.co/v1",
    apiKey: process.env.HF_API_KEY,
    model: process.env.HF_MODEL || "openai/gpt-oss-120b",
  },
  {
    name: "cloudflare",
    label: "Cloudflare Workers AI",
    baseURL: process.env.CLOUDFLARE_ACCOUNT_ID
      ? `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`
      : "",
    apiKey: process.env.CLOUDFLARE_API_TOKEN,
    model: process.env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.1-8b-instruct",
  },
  {
    name: "ollama-cloud",
    label: "Ollama Cloud",
    baseURL: "https://ollama.com/v1",
    apiKey: process.env.OLLAMA_CLOUD_API_KEY,
    model: process.env.OLLAMA_CLOUD_MODEL || "llama3.3",
  },
  {
    name: "ollama",
    label: "Ollama (Lokal)",
    baseURL: `${(process.env.OLLAMA_HOST || "http://localhost:11434").replace(/\/$/, "")}/v1`,
    apiKey: "ollama",
    model: process.env.OLLAMA_MODEL || "qwen2.5:3b",
    alwaysAvailable: true,
    extraBody: {
      num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 8192,
      repeat_penalty: 1.3,
      options: {
        num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 8192,
        repeat_penalty: 1.3,
      },
    },
  },
];

// ── SCOPED CIRCUIT BREAKER ───────────────────────────────────────────────────
// Server keys use scope "server:<name>".
// BYOK keys use scope "user:<sessionId>:<name>" so one user's exhausted or
// invalid key NEVER trips cooldown for other users or the shared server pool.
const cooldowns = new Map();
const COOLDOWN_DEFAULT_MS = 60_000;
const COOLDOWN_MAX_MS = 300_000;

function cooldownKey(provider, sessionId) {
  if (provider._isByok && sessionId) return `user:${sessionId}:${provider.name}`;
  return `server:${provider.name}`;
}

function parseRetryAfterMs(headerVal) {
  if (!headerVal) return COOLDOWN_DEFAULT_MS;
  const raw = String(headerVal).trim();

  // Plain numeric seconds (e.g. "12" or "12.5")
  if (/^\d+(\.\d+)?$/.test(raw)) {
    return Math.min(Math.max(Math.ceil(parseFloat(raw) * 1000), 1000), COOLDOWN_MAX_MS);
  }

  // Compound duration strings (e.g. "1m30s", "6s", "500ms", "2h")
  const durationRe = /(\d+(?:\.\d+)?)(h|ms|m|s)/gi;
  let totalMs = 0;
  let matched = false;
  let m;
  while ((m = durationRe.exec(raw)) !== null) {
    matched = true;
    const val = parseFloat(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === "h") totalMs += val * 3_600_000;
    else if (unit === "m") totalMs += val * 60_000;
    else if (unit === "s") totalMs += val * 1000;
    else if (unit === "ms") totalMs += val;
  }
  if (matched && totalMs > 0) {
    return Math.min(Math.max(Math.ceil(totalMs), 1000), COOLDOWN_MAX_MS);
  }

  // HTTP-date format
  const dateMs = Date.parse(raw);
  if (!isNaN(dateMs)) {
    const diff = dateMs - Date.now();
    if (diff > 0) return Math.min(diff, COOLDOWN_MAX_MS);
  }

  return COOLDOWN_DEFAULT_MS;
}

function setCooldown(provider, sessionId, retryAfterHeader) {
  const key = cooldownKey(provider, sessionId);
  const ms = parseRetryAfterMs(retryAfterHeader);
  cooldowns.set(key, Date.now() + ms);
}

function isCoolingDown(provider, sessionId) {
  const key = cooldownKey(provider, sessionId);
  const until = cooldowns.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldowns.delete(key);
    return false;
  }
  return true;
}

function getCooldownRemainingMs(provider, sessionId) {
  const until = cooldowns.get(cooldownKey(provider, sessionId));
  if (!until) return 0;
  return Math.max(0, until - Date.now());
}

/** Returns server-level cooldowns (never leaks per-user BYOK cooldowns). */
function getCooldownStatus() {
  const now = Date.now();
  const out = {};
  for (const [key, until] of cooldowns) {
    if (!key.startsWith("server:")) continue;
    if (until > now) {
      const name = key.slice("server:".length);
      out[name] = {
        coolingUntil: new Date(until).toISOString(),
        remainingMs: until - now,
      };
    } else {
      cooldowns.delete(key);
    }
  }
  return out;
}

// ── ERROR CLASSIFICATION & TIMEOUT ───────────────────────────────────────────
const PROVIDER_TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS) || 20_000;
const STREAM_IDLE_TIMEOUT_MS = Number(process.env.STREAM_IDLE_TIMEOUT_MS) || 15_000;
const REASONING_MODEL_PATTERN = /gpt-oss|nemotron|deepseek-r1|o1-|o3-/i;

function isReasoningModel(modelId) {
  return REASONING_MODEL_PATTERN.test(modelId || "");
}

function classifyError(status, message = "") {
  if (status === 401 || status === 403) return "auth_error";
  if (status === 429) return "rate_limited";
  if (status === 503 || status === 529) return "overloaded";
  if (status === 404 || /model_not_found|decommissioned|does not exist/i.test(message)) return "model_error";
  if (status === 400) return "bad_request";
  if (/timeout|aborted/i.test(message)) return "timeout";
  if (/empty/i.test(message)) return "empty_response";
  return "network_error";
}

function buildHeaders(provider) {
  const headers = {
    "Content-Type": "application/json",
    ...(provider.extraHeaders || {}),
  };
  if (provider.authHeaderName) {
    headers[provider.authHeaderName] = provider.apiKey;
  } else if (provider.apiKey) {
    headers.Authorization = `Bearer ${provider.apiKey}`;
  }
  return headers;
}

function buildRequestBody(provider, { messages, tools, toolChoice, temperature, max_tokens, stream }) {
  const body = {
    model: provider.model,
    messages,
    ...(provider.extraBody || {}),
  };
  if (tools && tools.length) {
    body.tools = tools;
    if (toolChoice) body.tool_choice = toolChoice;
  }
  body.temperature = temperature ?? 0.4;
  body.max_tokens = max_tokens ?? 150;
  if (stream) body.stream = true;

  if (isReasoningModel(provider.model)) {
    if (body.reasoning_effort === undefined) body.reasoning_effort = "low";
    body.max_tokens = Math.max(body.max_tokens, 1024);
  }
  return body;
}

function isProviderReady(provider) {
  if (provider.alwaysAvailable) return true;
  if (!provider.apiKey) return false;
  if (!provider.baseURL) return false;
  return true;
}

/**
 * Shallow-clones a provider with a user's BYOK credentials + optional model.
 * Never mutates the module-level PROVIDERS list.
 */
function withUserOverride(provider, userKeys) {
  const o = userKeys && userKeys[provider.name];
  if (!o) return provider;

  if (provider.name === "cloudflare") {
    const accountId = o.accountId || process.env.CLOUDFLARE_ACCOUNT_ID;
    const apiToken = o.apiToken || provider.apiKey;
    if (!accountId || !apiToken) return provider;
    const isByok = !!(o.accountId || o.apiToken);
    return {
      ...provider,
      apiKey: apiToken,
      baseURL: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`,
      model: o.model || provider.model,
      _isByok: isByok,
    };
  }

  if (!o.apiKey && !o.model) return provider;
  return {
    ...provider,
    apiKey: o.apiKey || provider.apiKey,
    model: o.model || provider.model,
    _isByok: !!o.apiKey,
  };
}

/**
 * Builds the ordered list of candidate providers for a request:
 * 1. forceProvider (Dev Mode) isolates a single provider with no fallback.
 * 2. Otherwise, user's BYOK keys are applied FIRST.
 * 3. If user has `preferredProvider`, it is promoted to index 0 (fallback still intact).
 * 4. If user has BYOK keys and `fallbackToServer === false`, server-only cloud
 *    keys are excluded (keeps quota strictly on the user's own keys).
 */
function resolveCandidates({ userKeys, preferences, forceProvider }) {
  const resolved = PROVIDERS.map((p) => withUserOverride(p, userKeys));

  if (forceProvider) {
    const only = resolved.find((p) => p.name === forceProvider);
    if (!only) throw new Error(`Unknown provider "${forceProvider}"`);
    if (!isProviderReady(only)) {
      throw new Error(`Provider "${forceProvider}" belum memiliki API key (baik di server .env maupun BYOK Anda).`);
    }
    return [only];
  }

  const hasAnyByok = resolved.some((p) => p._isByok);
  const fallbackToServer = preferences?.fallbackToServer !== false;

  let active = resolved.filter((p) => {
    if (!isProviderReady(p)) return false;
    if (hasAnyByok && !fallbackToServer && !p._isByok && !p.alwaysAvailable) {
      return false;
    }
    return true;
  });

  // Prioritize BYOK keys ahead of uncustomized server keys, while preserving
  // the user's preferredProvider at the very top.
  const byokFirst = [];
  const serverRest = [];
  for (const p of active) {
    if (p._isByok) byokFirst.push(p);
    else serverRest.push(p);
  }
  active = [...byokFirst, ...serverRest];

  const preferred = preferences?.preferredProvider;
  if (preferred) {
    const idx = active.findIndex((p) => p.name === preferred);
    if (idx > 0) {
      const [item] = active.splice(idx, 1);
      active.unshift(item);
    }
  }

  return active;
}

async function fetchWithTimeout(url, init, timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      const err = new Error("Request aborted by client");
      err.name = "AbortError";
      throw err;
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      const te = new Error(`timeout after ${timeoutMs}ms`);
      te.errorType = "timeout";
      throw te;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}

async function callProvider(provider, opts) {
  const body = buildRequestBody(provider, { ...opts, stream: false });
  const headers = buildHeaders(provider);
  const url = `${provider.baseURL}/chat/completions`;

  let res = await fetchWithTimeout(
    url,
    { method: "POST", headers, body: JSON.stringify(body) },
    PROVIDER_TIMEOUT_MS,
    opts.signal
  );

  // Some OpenAI-compat providers reject object-form tool_choice with 400.
  // Retry once with tool_choice: "auto" before failing over to next provider.
  if (!res.ok && res.status === 400 && body.tool_choice && typeof body.tool_choice === "object") {
    const fallbackBody = { ...body, tool_choice: "auto" };
    res = await fetchWithTimeout(
      url,
      { method: "POST", headers, body: JSON.stringify(fallbackBody) },
      PROVIDER_TIMEOUT_MS,
      opts.signal
    );
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`[${provider.name}] (${res.status}): ${text.slice(0, 320)}`);
    err.status = res.status;
    err.errorType = classifyError(res.status, text);
    err.retryAfter = res.headers.get("retry-after") || res.headers.get("x-ratelimit-reset-requests");
    throw err;
  }

  const data = await res.json();
  // Catch silent empty replies on non-tool calls so fallback chain can recover.
  const hasTools = !!(opts.tools && opts.tools.length);
  if (!hasTools) {
    const content = data?.choices?.[0]?.message?.content;
    if (!content || !String(content).trim()) {
      const err = new Error(`[${provider.name}] empty response`);
      err.errorType = "empty_response";
      throw err;
    }
  }
  return data;
}

/**
 * Standard non-streaming call with automatic fallback and BYOK routing.
 */
async function chat({
  messages,
  tools,
  toolChoice,
  temperature,
  max_tokens,
  forceProvider,
  userKeys,
  preferences,
  sessionId,
  signal,
}) {
  const active = resolveCandidates({ userKeys, preferences, forceProvider });

  if (active.length === 0) {
    throw new Error(
      "Tidak ada provider AI yang siap. Isi API key di Pengaturan → API Key (BYOK), atur .env di server, atau jalankan Ollama secara lokal."
    );
  }

  const attempts = [];
  for (const provider of active) {
    if (isCoolingDown(provider, sessionId) && active.length > 1) {
      const remainSec = Math.ceil(getCooldownRemainingMs(provider, sessionId) / 1000);
      attempts.push({ provider: provider.name, byok: !!provider._isByok, errorType: "rate_limited", message: `cooling (${remainSec}s left)` });
      continue;
    }
    try {
      const data = await callProvider(provider, { messages, tools, toolChoice, temperature, max_tokens, signal });
      return {
        ...data,
        _provider: provider.name,
        _model: provider.model,
        _byok: !!provider._isByok,
      };
    } catch (err) {
      if (signal && signal.aborted) throw err;
      if (err.status === 429 || err.status === 503 || err.status === 529) {
        setCooldown(provider, sessionId, err.retryAfter);
      }
      const errorType = err.errorType || classifyError(err.status, err.message);
      console.warn(`[provider fallback] ${provider.name}${provider._isByok ? " (BYOK)" : ""} failed (${errorType}): ${err.message}`);
      attempts.push({
        provider: provider.name,
        byok: !!provider._isByok,
        errorType,
        status: err.status || null,
        message: err.message,
      });
    }
  }

  const summary = attempts.map((a) => `${a.provider}${a.byok ? "[BYOK]" : ""}: ${a.message}`).join(" | ");
  const combined = new Error(`Semua ${active.length} provider gagal. ${summary}`);
  combined.attempts = attempts;
  throw combined;
}

/**
 * Streaming chat generator with per-chunk idle timeout, client abort handling,
 * full BYOK override (including Cloudflare + custom model), and scoped cooldowns.
 * Calls `onDelta(text)` for each token fragment and resolves with metadata.
 */
async function chatStream({
  messages,
  temperature,
  max_tokens,
  forceProvider,
  userKeys,
  preferences,
  sessionId,
  signal,
  onDelta,
}) {
  const active = resolveCandidates({ userKeys, preferences, forceProvider });
  if (active.length === 0) {
    throw new Error(
      "Tidak ada provider AI yang siap. Isi API key di Pengaturan → API Key (BYOK), atur .env di server, atau jalankan Ollama secara lokal."
    );
  }

  const attempts = [];
  for (const provider of active) {
    if (isCoolingDown(provider, sessionId) && active.length > 1) {
      const remainSec = Math.ceil(getCooldownRemainingMs(provider, sessionId) / 1000);
      attempts.push({ provider: provider.name, byok: !!provider._isByok, errorType: "rate_limited", message: `cooling (${remainSec}s left)` });
      continue;
    }

    const controller = new AbortController();
    let idleTimer = null;
    let timedOut = false;
    const armIdleTimer = (ms) => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, ms);
    };
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) throw new Error("Client disconnected");
      signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    let emittedAny = false;
    try {
      const body = buildRequestBody(provider, { messages, temperature, max_tokens, stream: true });
      const headers = buildHeaders(provider);
      armIdleTimer(PROVIDER_TIMEOUT_MS);

      const res = await fetch(`${provider.baseURL}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(`[${provider.name}] (${res.status}): ${text.slice(0, 320)}`);
        err.status = res.status;
        err.errorType = classifyError(res.status, text);
        err.retryAfter = res.headers.get("retry-after") || res.headers.get("x-ratelimit-reset-requests");
        throw err;
      }

      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        // Non-streaming fallback if a provider returns JSON despite stream:true
        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content || "";
        if (!content.trim()) {
          const err = new Error(`[${provider.name}] empty response`);
          err.errorType = "empty_response";
          throw err;
        }
        onDelta(content);
        return { _provider: provider.name, _model: provider.model, _byok: !!provider._isByok, text: content };
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";

      for await (const chunk of res.body) {
        if (signal && signal.aborted) throw new Error("Client disconnected");
        armIdleTimer(STREAM_IDLE_TIMEOUT_MS);
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") break;
          try {
            const parsed = JSON.parse(payload);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              emittedAny = true;
              full += delta;
              onDelta(delta);
            }
          } catch {
            // Skip malformed SSE chunk lines
          }
        }
      }

      if (!full.trim()) {
        const err = new Error(`[${provider.name}] empty stream response`);
        err.errorType = "empty_response";
        throw err;
      }

      return { _provider: provider.name, _model: provider.model, _byok: !!provider._isByok, text: full };
    } catch (err) {
      if (signal && signal.aborted) throw err;
      if (timedOut) {
        err.errorType = "timeout";
        err.message = `[${provider.name}] stream timeout`;
      }
      if (err.status === 429 || err.status === 503 || err.status === 529) {
        setCooldown(provider, sessionId, err.retryAfter);
      }
      // If tokens already streamed to the browser, don't splice a second provider's reply.
      if (emittedAny) throw err;
      const errorType = err.errorType || classifyError(err.status, err.message);
      console.warn(`[stream fallback] ${provider.name}${provider._isByok ? " (BYOK)" : ""} failed (${errorType}): ${err.message}`);
      attempts.push({
        provider: provider.name,
        byok: !!provider._isByok,
        errorType,
        status: err.status || null,
        message: err.message,
      });
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      if (signal) signal.removeEventListener("abort", onExternalAbort);
    }
  }

  const summary = attempts.map((a) => `${a.provider}${a.byok ? "[BYOK]" : ""}: ${a.message}`).join(" | ");
  const combined = new Error(`Semua ${active.length} provider gagal. ${summary}`);
  combined.attempts = attempts;
  throw combined;
}

/**
 * Verifies a provider key (either unsaved form values or saved BYOK values)
 * with a lightweight 1-token chat completion ping.
 */
async function testProviderKey(providerName, credentials = {}) {
  const base = PROVIDERS.find((p) => p.name === providerName);
  if (!base) {
    return { ok: false, errorType: "bad_request", error: `Provider "${providerName}" tidak dikenal.` };
  }
  const provider = withUserOverride(base, { [providerName]: credentials });
  if (!isProviderReady(provider)) {
    return { ok: false, errorType: "auth_error", error: "Kredensial belum lengkap (pastikan API key / Account ID terisi)." };
  }

  const startedAt = Date.now();
  try {
    const body = buildRequestBody(provider, {
      messages: [{ role: "user", content: "Balas singkat: ok" }],
      temperature: 0,
      max_tokens: 16,
      stream: false,
    });
    const res = await fetchWithTimeout(
      `${provider.baseURL}/chat/completions`,
      { method: "POST", headers: buildHeaders(provider), body: JSON.stringify(body) },
      12_000
    );
    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const errorType = classifyError(res.status, text);
      let friendly = `HTTP ${res.status}`;
      if (errorType === "auth_error") friendly = "API key ditolak / tidak valid (401/403).";
      else if (errorType === "rate_limited") friendly = "Kuota habis atau terkena rate limit (429).";
      else if (errorType === "model_error") friendly = `Model "${provider.model}" tidak tersedia atau sudah dihentikan.`;
      return { ok: false, latencyMs, model: provider.model, errorType, error: friendly, detail: text.slice(0, 200) };
    }

    return { ok: true, latencyMs, model: provider.model };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const errorType = err.errorType || classifyError(null, err.message);
    return {
      ok: false,
      latencyMs,
      model: provider.model,
      errorType,
      error: errorType === "timeout" ? "Koneksi timeout (12s)." : `Gagal terhubung: ${err.message}`,
    };
  }
}

module.exports = {
  chat,
  chatStream,
  testProviderKey,
  resolveCandidates,
  PROVIDERS,
  getCooldownStatus,
};
