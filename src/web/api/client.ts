import type {
  ClientCase,
  EmergencyActionResult,
  EmpathyResult,
  EvaluationResult,
  FindingResult,
  ProviderHealthItem,
} from "@shared/types";

export interface DevLogEntry {
  time: string;
  endpoint: string;
  status: "OK" | "GAGAL";
  provider: string | null;
  latency: number;
  detail?: string;
}

type LogListener = (entry: DevLogEntry) => void;
const listeners = new Set<LogListener>();
export function onDevLog(fn: LogListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emitLog(entry: DevLogEntry) {
  listeners.forEach((fn) => fn(entry));
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const started = performance.now();
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const latency = Math.round(performance.now() - started);
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    detail?: string;
    _provider?: string;
  };
  if (!res.ok) {
    emitLog({
      time: new Date().toLocaleTimeString("id-ID"),
      endpoint: path,
      status: "GAGAL",
      provider: null,
      latency,
      detail: data.detail || data.error,
    });
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  emitLog({
    time: new Date().toLocaleTimeString("id-ID"),
    endpoint: path,
    status: "OK",
    provider: data._provider ?? null,
    latency,
  });
  return data;
}

export const api = {
  getCategories: () => request<string[]>("/cases/categories"),
  getDdMaster: () => request<string[]>("/cases/dd-master"),
  getRandomCase: (kategori: string[]) =>
    request<ClientCase>("/cases/random", { method: "POST", body: JSON.stringify({ kategori }) }),
  evaluateCase: (kategori: string, id: string, diagnosisKerja: string, diagnosisBanding: string[]) =>
    request<EvaluationResult>(`/cases/${kategori}/${id}/evaluate`, {
      method: "POST",
      body: JSON.stringify({ diagnosisKerja, diagnosisBanding }),
    }),
  revealCase: (kategori: string, id: string) => request<Record<string, unknown>>(`/cases/${kategori}/${id}/reveal`),
  performExam: (payload: {
    kategori: string;
    id: string;
    step: "pf" | "penunjang";
    query: string;
    done: string[];
  }) =>
    request<{ matched: string[]; results: FindingResult[]; _provider?: string; _model?: string }>("/exam/perform", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  emergencyExam: (payload: {
    kategori: string;
    id: string;
    query: string;
    done: string[];
  }) =>
    request<{ matched: string[]; results: FindingResult[]; _provider?: string }>("/emergency/periksa", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  emergencyAction: (payload: {
    kategori: string;
    id: string;
    pesan: string;
    done: string[];
  }) =>
    request<EmergencyActionResult>("/emergency/tindakan", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  scoreEmpathy: (history: { role: string; content: string }[]) =>
    request<EmpathyResult>("/chat/empati", { method: "POST", body: JSON.stringify({ history }) }),
  getProviderHealth: () => request<{ providers: ProviderHealthItem[] }>("/health/providers"),
};

export async function streamAnamnesis(
  payload: {
    kategori: string;
    id: string;
    history: { role: string; content: string }[];
    message: string;
  },
  callbacks: {
    signal?: AbortSignal;
    onDelta: (delta: string) => void;
    onDone: (meta: { provider: string; model: string }) => void;
  }
): Promise<void> {
  const started = performance.now();
  const res = await fetch("/api/chat/anamnesis-stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: callbacks.signal,
  });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let gotDone = false;

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const evt = JSON.parse(trimmed.slice(5).trim()) as {
      delta?: string;
      done?: boolean;
      provider?: string;
      model?: string;
      error?: string;
    };
    if (evt.error) throw new Error(evt.error);
    if (evt.delta) callbacks.onDelta(evt.delta);
    if (evt.done) {
      gotDone = true;
      emitLog({
        time: new Date().toLocaleTimeString("id-ID"),
        endpoint: "/chat/anamnesis-stream",
        status: "OK",
        provider: evt.provider ?? null,
        latency: Math.round(performance.now() - started),
      });
      callbacks.onDone({ provider: evt.provider || "-", model: evt.model || "-" });
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) handleLine(line);
  }
  if (buffer.trim()) handleLine(buffer);

  if (!gotDone) {
    emitLog({
      time: new Date().toLocaleTimeString("id-ID"),
      endpoint: "/chat/anamnesis-stream",
      status: "GAGAL",
      provider: null,
      latency: Math.round(performance.now() - started),
      detail: "Stream berakhir tanpa respons.",
    });
    throw new Error("Koneksi ke pasien AI terputus tanpa respons.");
  }
}
