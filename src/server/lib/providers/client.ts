import type { ProviderId } from "../../../shared/types.js";
import { PROVIDER_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS } from "../../config.js";
import { getClassaiConfig, type ProviderConfig } from "./registry.js";

export interface ChatRequestOptions {
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  tools?: unknown[];
  toolChoice?: unknown;
  temperature?: number;
  maxTokens?: number;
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
}

let coolingUntilMs = 0;
const COOLDOWN_DEFAULT_MS = 30_000;
const COOLDOWN_MAX_MS = 180_000;
const REASONING_MODEL_RE = /gpt-oss|nemotron|deepseek-r1|o1-|o3-/i;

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

function setCooldown(retryAfter?: string | null) {
  coolingUntilMs = Date.now() + parseRetryAfterMs(retryAfter);
}

export function getServerCooldownStatus(): { coolingUntil?: string; remainingMs?: number } {
  const now = Date.now();
  if (coolingUntilMs > now) {
    return {
      coolingUntil: new Date(coolingUntilMs).toISOString(),
      remainingMs: coolingUntilMs - now,
    };
  }
  coolingUntilMs = 0;
  return {};
}

function requireClassai(): ProviderConfig {
  const p = getClassaiConfig();
  if (!p.apiKey) {
    throw new Error("CLASSAI_API_KEY belum dikonfigurasi di environment server.");
  }
  return p;
}

function buildHeaders(p: ProviderConfig): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${p.apiKey}`,
  };
}

function buildBody(p: ProviderConfig, opts: ChatRequestOptions, stream: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: p.model,
    messages: opts.messages,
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
      throw new Error(`timeout after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onAbort);
  }
}

export async function callChat(opts: ChatRequestOptions): Promise<OpenAiLikeResponse> {
  const p = requireClassai();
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
      setCooldown(retryAfter);
    }
    throw new Error(`Classai Router error (${res.status}): ${text.slice(0, 220)}`);
  }

  const data = (await res.json()) as Omit<OpenAiLikeResponse, "_provider" | "_model">;
  if (!opts.tools?.length) {
    const content = data.choices?.[0]?.message?.content;
    if (!content || !content.trim()) {
      throw new Error("Classai Router mengembalikan respons kosong.");
    }
  }

  return { ...data, _provider: p.name, _model: p.model };
}

export async function callChatStream(opts: StreamOptions): Promise<{
  provider: ProviderId;
  model: string;
  text: string;
}> {
  const p = requireClassai();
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
        setCooldown(retryAfter);
      }
      throw new Error(`Classai Router error (${res.status}): ${text.slice(0, 220)}`);
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = (await res.json()) as OpenAiLikeResponse;
      const content = data.choices?.[0]?.message?.content || "";
      if (!content.trim()) {
        throw new Error("Classai Router mengembalikan respons kosong.");
      }
      opts.onDelta(content);
      return { provider: p.name, model: p.model, text: content };
    }

    if (!res.body) {
      throw new Error("Classai Router tidak mengembalikan stream body.");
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
            full += delta;
            opts.onDelta(delta);
          }
        } catch {
          // Skip malformed SSE line
        }
      }
    }

    if (!full.trim()) {
      throw new Error("Classai Router mengembalikan stream kosong.");
    }
    return { provider: p.name, model: p.model, text: full };
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    if (timedOut) throw new Error("Classai Router stream timeout.");
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}
