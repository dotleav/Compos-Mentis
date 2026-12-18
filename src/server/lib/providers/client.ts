import type { ByokPreferences, ProviderId, TestKeyResponse } from "../../../shared/types.js";
import { PROVIDER_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS } from "../../config.js";
import { getProviderConfigs, type ProviderConfig } from "./registry.js";

export interface UserCredential {
  apiKey?: string;
  accountId?: string;
  apiToken?: string;
  model?: string;
}

export type UserKeyMap = Partial<Record<ProviderId, UserCredential>>;

export interface ResolvedProvider extends ProviderConfig {
  isByok: boolean;
}

export interface ChatRequestOptions {
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  tools?: unknown[];
  toolChoice?: unknown;
  temperature?: number;
  maxTokens?: number;
  forceProvider?: ProviderId;
  userKeys?: UserKeyMap;
  preferences?: ByokPreferences;
  sessionId?: string | null;
  signal?: AbortSignal;
}

export interface StreamOptions extends ChatRequestOptions {
  onDelta: (chunk: string) => void;
}

export interface OpenAiLikeResponse {
  choices?: {
    message?: {
      content?: string | null;
      tool_calls?: { function?: { name?: string; arguments?: string | Record<string, unknown> } }[];
    };
  }[];
  _provider: ProviderId;
  _model: string;
  _byok: boolean;
}

export interface ProviderAttempt {
  provider: ProviderId;
  byok: boolean;
  errorType: string;
  status?: number;
  message: string;
}

const cooldowns = new Map<string, number>();
const COOLDOWN_DEFAULT_MS = 60_000;
const COOLDOWN_MAX_MS = 300_000;
const REASONING_MODEL_RE = /gpt-oss|nemotron|deepseek-r1|o1-|o3-/i;

function cooldownKey(p: ResolvedProvider, sessionId?: string | null): string {
  return p.isByok && sessionId ? `user:${sessionId}:${p.name}` : `server:${p.name}`;
}

function parseRetryAfterMs(headerVal?: string | null): number {
  if (!headerVal) return COOLDOWN_DEFAULT_MS;
  const raw = headerVal.trim();
  if (/^\d+(\.\d+)?$/.test(raw)) {
    return Math.min(Math.max(Math.ceil(parseFloat(raw) * 1000), 1000), COOLDOWN_MAX_MS);
  }
  const re = /(\d+(?:\.\d+)?)(h|ms|m|s)/gi;
  let total = 0;
  let hit = false;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    hit = true;
    const v = parseFloat(m[1]);
    const u = m[2].toLowerCase();
    total += u === "h" ? v * 3_600_000 : u === "m" ? v * 60_000 : u === "s" ? v * 1000 : v;
  }
  if (hit && total > 0) return Math.min(Math.max(Math.ceil(total), 1000), COOLDOWN_MAX_MS);
  const dateMs = Date.parse(raw);
  if (!isNaN(dateMs) && dateMs > Date.now()) return Math.min(dateMs - Date.now(), COOLDOWN_MAX_MS);
  return COOLDOWN_DEFAULT_MS;
}

function setCooldown(p: ResolvedProvider, sessionId: string | null | undefined, retryAfter?: string | null) {
  cooldowns.set(cooldownKey(p, sessionId), Date.now() + parseRetryAfterMs(retryAfter));
}

function remainingCooldownMs(p: ResolvedProvider, sessionId?: string | null): number {
  const key = cooldownKey(p, sessionId);
  const until = cooldowns.get(key);
  if (!until) return 0;
  if (Date.now() >= until) {
    cooldowns.delete(key);
    return 0;
  }
  return until - Date.now();
}

export function getServerCooldownStatus(): Record<string, { coolingUntil: string; remainingMs: number }> {
  const now = Date.now();
  const out: Record<string, { coolingUntil: string; remainingMs: number }> = {};
  for (const [key, until] of cooldowns) {
    if (!key.startsWith("server:")) continue;
    if (until > now) {
      out[key.slice("server:".length)] = {
        coolingUntil: new Date(until).toISOString(),
        remainingMs: until - now,
      };
    } else {
      cooldowns.delete(key);
    }
  }
  return out;
}

function classifyError(status?: number | null, message = ""): string {
  if (status === 401 || status === 403) return "auth_error";
  if (status === 429) return "rate_limited";
  if (status === 503 || status === 529) return "overloaded";
  if (status === 404 || /model_not_found|decommissioned|does not exist/i.test(message)) return "model_error";
  if (status === 400) return "bad_request";
  if (/timeout|aborted/i.test(message)) return "timeout";
  if (/empty/i.test(message)) return "empty_response";
  return "network_error";
}

function isReady(p: ResolvedProvider): boolean {
  return !!p.alwaysAvailable || (!!p.apiKey && !!p.baseURL);
}

function applyUserOverride(p: ProviderConfig, userKeys?: UserKeyMap): ResolvedProvider {
  const o = userKeys?.[p.name];
  if (!o) return { ...p, isByok: false };

  if (p.name === "cloudflare") {
    const accountId = o.accountId || process.env.CLOUDFLARE_ACCOUNT_ID || "";
    const apiToken = o.apiToken || p.apiKey;
    if (!accountId || !apiToken) return { ...p, isByok: false };
    return {
      ...p,
      apiKey: apiToken,
      baseURL: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`,
      model: o.model || p.model,
      isByok: !!(o.accountId || o.apiToken),
    };
  }

  return {
    ...p,
    apiKey: o.apiKey || p.apiKey,
    model: o.model || p.model,
    isByok: !!o.apiKey,
  };
}

export function resolveCandidates(opts: {
  userKeys?: UserKeyMap;
  preferences?: ByokPreferences;
  forceProvider?: ProviderId;
}): ResolvedProvider[] {
  const resolved = getProviderConfigs().map((p) => applyUserOverride(p, opts.userKeys));

  if (opts.forceProvider) {
    const only = resolved.find((p) => p.name === opts.forceProvider);
    if (!only) throw new Error(`Provider "${opts.forceProvider}" tidak dikenal.`);
    if (!isReady(only)) {
      throw new Error(`Provider "${opts.forceProvider}" belum memiliki API key.`);
    }
    return [only];
  }

  const hasAnyByok = resolved.some((p) => p.isByok);
  const fallbackToServer = opts.preferences?.fallbackToServer !== false;

  const usable = resolved.filter((p) => {
    if (!isReady(p)) return false;
    if (hasAnyByok && !fallbackToServer && !p.isByok && !p.alwaysAvailable) return false;
    return true;
  });

  const ordered = [
    ...usable.filter((p) => p.isByok),
    ...usable.filter((p) => !p.isByok),
  ];

  const preferred = opts.preferences?.preferredProvider;
  if (preferred) {
    const idx = ordered.findIndex((p) => p.name === preferred);
    if (idx > 0) {
      const [item] = ordered.splice(idx, 1);
      ordered.unshift(item);
    }
  }
  return ordered;
}

function buildHeaders(p: ResolvedProvider): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(p.extraHeaders || {}),
    ...(p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {}),
  };
}

function buildBody(p: ResolvedProvider, opts: ChatRequestOptions, stream: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: p.model,
    messages: opts.messages,
    ...(p.extraBody || {}),
    temperature: opts.temperature ?? 0.4,
    max_tokens: opts.maxTokens ?? 150,
  };
  if (opts.tools?.length) {
    body.tools = opts.tools;
    if (opts.toolChoice) body.tool_choice = opts.toolChoice;
  }
  if (stream) body.stream = true;

  if (REASONING_MODEL_RE.test(p.model)) {
    body.reasoning_effort = "low";
    body.max_tokens = Math.max(Number(body.max_tokens), 1024);
  }
  return body;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new Error("Request aborted");
    }
    externalSignal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      const te = new Error(`timeout after ${timeoutMs}ms`);
      (te as Error & { errorType?: string }).errorType = "timeout";
      throw te;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onAbort);
  }
}

export class AllProvidersFailedError extends Error {
  attempts: ProviderAttempt[];
  constructor(count: number, attempts: ProviderAttempt[]) {
    const summary = attempts.map((a) => `${a.provider}${a.byok ? "[BYOK]" : ""}: ${a.message}`).join(" | ");
    super(`Semua ${count} provider gagal. ${summary}`);
    this.attempts = attempts;
  }
}

export async function callChat(opts: ChatRequestOptions): Promise<OpenAiLikeResponse> {
  const active = resolveCandidates(opts);
  if (!active.length) {
    throw new Error("Tidak ada provider AI siap. Tambahkan key di Pengaturan → API Key (BYOK) atau jalankan Ollama.");
  }

  const attempts: ProviderAttempt[] = [];
  for (const p of active) {
    const coolMs = remainingCooldownMs(p, opts.sessionId);
    if (coolMs > 0 && active.length > 1) {
      attempts.push({
        provider: p.name,
        byok: p.isByok,
        errorType: "rate_limited",
        message: `cooling (${Math.ceil(coolMs / 1000)}s left)`,
      });
      continue;
    }
    try {
      const url = `${p.baseURL}/chat/completions`;
      const headers = buildHeaders(p);
      let body = buildBody(p, opts, false);

      let res = await fetchWithTimeout(
        url,
        { method: "POST", headers, body: JSON.stringify(body) },
        PROVIDER_TIMEOUT_MS,
        opts.signal
      );

      if (!res.ok && res.status === 400 && typeof body.tool_choice === "object") {
        body = { ...body, tool_choice: "auto" };
        res = await fetchWithTimeout(
          url,
          { method: "POST", headers, body: JSON.stringify(body) },
          PROVIDER_TIMEOUT_MS,
          opts.signal
        );
      }

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const retryAfter = res.headers.get("retry-after") || res.headers.get("x-ratelimit-reset-requests");
        if (res.status === 429 || res.status === 503 || res.status === 529) {
          setCooldown(p, opts.sessionId, retryAfter);
        }
        attempts.push({
          provider: p.name,
          byok: p.isByok,
          errorType: classifyError(res.status, text),
          status: res.status,
          message: `(${res.status}) ${text.slice(0, 220)}`,
        });
        continue;
      }

      const data = (await res.json()) as Omit<OpenAiLikeResponse, "_provider" | "_model" | "_byok">;
      if (!opts.tools?.length) {
        const content = data.choices?.[0]?.message?.content;
        if (!content || !content.trim()) {
          attempts.push({ provider: p.name, byok: p.isByok, errorType: "empty_response", message: "empty response" });
          continue;
        }
      }

      return { ...data, _provider: p.name, _model: p.model, _byok: p.isByok };
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      const e = err as Error & { errorType?: string };
      attempts.push({
        provider: p.name,
        byok: p.isByok,
        errorType: e.errorType || classifyError(null, e.message),
        message: e.message,
      });
    }
  }

  throw new AllProvidersFailedError(active.length, attempts);
}

export async function callChatStream(opts: StreamOptions): Promise<{
  provider: ProviderId;
  model: string;
  byok: boolean;
  text: string;
}> {
  const active = resolveCandidates(opts);
  if (!active.length) {
    throw new Error("Tidak ada provider AI siap. Tambahkan key di Pengaturan → API Key (BYOK) atau jalankan Ollama.");
  }

  const attempts: ProviderAttempt[] = [];
  for (const p of active) {
    const coolMs = remainingCooldownMs(p, opts.sessionId);
    if (coolMs > 0 && active.length > 1) {
      attempts.push({
        provider: p.name,
        byok: p.isByok,
        errorType: "rate_limited",
        message: `cooling (${Math.ceil(coolMs / 1000)}s left)`,
      });
      continue;
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const armTimer = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, ms);
    };
    const onAbort = () => controller.abort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    let emitted = false;
    try {
      armTimer(PROVIDER_TIMEOUT_MS);
      const res = await fetch(`${p.baseURL}/chat/completions`, {
        method: "POST",
        headers: buildHeaders(p),
        body: JSON.stringify(buildBody(p, opts, true)),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const retryAfter = res.headers.get("retry-after") || res.headers.get("x-ratelimit-reset-requests");
        if (res.status === 429 || res.status === 503 || res.status === 529) {
          setCooldown(p, opts.sessionId, retryAfter);
        }
        attempts.push({
          provider: p.name,
          byok: p.isByok,
          errorType: classifyError(res.status, text),
          status: res.status,
          message: `(${res.status}) ${text.slice(0, 220)}`,
        });
        continue;
      }

      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data = (await res.json()) as OpenAiLikeResponse;
        const content = data.choices?.[0]?.message?.content || "";
        if (!content.trim()) {
          attempts.push({ provider: p.name, byok: p.isByok, errorType: "empty_response", message: "empty json" });
          continue;
        }
        opts.onDelta(content);
        return { provider: p.name, model: p.model, byok: p.isByok, text: content };
      }

      if (!res.body) {
        attempts.push({ provider: p.name, byok: p.isByok, errorType: "empty_response", message: "no body stream" });
        continue;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";

      while (true) {
        armTimer(STREAM_IDLE_TIMEOUT_MS);
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") break;
          try {
            const parsed = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] };
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              emitted = true;
              full += delta;
              opts.onDelta(delta);
            }
          } catch {
            // Skip malformed SSE line
          }
        }
      }

      if (!full.trim()) {
        attempts.push({ provider: p.name, byok: p.isByok, errorType: "empty_response", message: "empty stream" });
        continue;
      }
      return { provider: p.name, model: p.model, byok: p.isByok, text: full };
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      if (emitted) throw err;
      const e = err as Error;
      attempts.push({
        provider: p.name,
        byok: p.isByok,
        errorType: timedOut ? "timeout" : classifyError(null, e.message),
        message: timedOut ? "stream timeout" : e.message,
      });
    } finally {
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
    }
  }

  throw new AllProvidersFailedError(active.length, attempts);
}

export async function testProviderKey(
  providerName: ProviderId,
  credentials: UserCredential
): Promise<TestKeyResponse> {
  const base = getProviderConfigs().find((p) => p.name === providerName);
  if (!base) return { ok: false, errorType: "bad_request", error: `Provider "${providerName}" tidak dikenal.` };

  const provider = applyUserOverride(base, { [providerName]: credentials });
  if (!isReady(provider)) {
    return { ok: false, errorType: "auth_error", error: "Kredensial belum lengkap." };
  }

  const startedAt = Date.now();
  try {
    const res = await fetchWithTimeout(
      `${provider.baseURL}/chat/completions`,
      {
        method: "POST",
        headers: buildHeaders(provider),
        body: JSON.stringify(
          buildBody(
            provider,
            { messages: [{ role: "user", content: "Balas singkat: ok" }], temperature: 0, maxTokens: 16 },
            false
          )
        ),
      },
      12_000
    );
    const latencyMs = Date.now() - startedAt;
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const errorType = classifyError(res.status, text);
      const error =
        errorType === "auth_error"
          ? "API key ditolak / tidak valid (401/403)."
          : errorType === "rate_limited"
            ? "Kuota habis atau rate limited (429)."
            : errorType === "model_error"
              ? `Model "${provider.model}" tidak tersedia.`
              : `HTTP ${res.status}`;
      return { ok: false, latencyMs, model: provider.model, errorType, error, detail: text.slice(0, 200) };
    }
    return { ok: true, latencyMs, model: provider.model };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const e = err as Error & { errorType?: string };
    return {
      ok: false,
      latencyMs,
      model: provider.model,
      errorType: e.errorType || "network_error",
      error: e.errorType === "timeout" ? "Koneksi timeout (12s)." : e.message,
    };
  }
}
