import { useEffect, useRef, useState } from "react";
import type { ChatMessage, ClientCase, ProviderId } from "@shared/types";
import { streamAnamnesis } from "../../api/client";

interface AnamnesisStepProps {
  kasus: ClientCase;
  messages: ChatMessage[];
  forceProvider?: ProviderId;
  onUpdateMessages: (updater: (prev: ChatMessage[]) => ChatMessage[]) => void;
  onBack: () => void;
  onNext: () => void;
}

export function AnamnesisStep({
  kasus,
  messages,
  forceProvider,
  onUpdateMessages,
  onBack,
  onNext,
}: AnamnesisStepProps) {
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, streaming]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const send = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;
    setError("");
    if (!textOverride) setInput("");

    const historyForApi = messages.map((m) => ({ role: m.role, content: m.content }));
    onUpdateMessages((prev) => [
      ...prev,
      { role: "user", content: text },
      { role: "assistant", content: "" },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    try {
      await streamAnamnesis(
        {
          kategori: kasus.kategori,
          id: kasus.id,
          history: historyForApi,
          message: text,
          forceProvider,
        },
        {
          signal: controller.signal,
          onDelta: (delta) => {
            onUpdateMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last && last.role === "assistant") {
                next[next.length - 1] = { ...last, content: last.content + delta };
              }
              return next;
            });
          },
          onDone: (meta) => {
            onUpdateMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last && last.role === "assistant") {
                next[next.length - 1] = { ...last, _provider: meta.provider, _byok: meta.byok };
              }
              return next;
            });
          },
        }
      );
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setError("Streaming dihentikan.");
      } else {
        setError((err as Error).message || "Gagal menghubungi pasien AI.");
      }
      onUpdateMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === "assistant" && !last.content.trim()) {
          return prev.slice(0, -1);
        }
        return prev;
      });
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const quickPrompts = [
    "Selamat pagi, dengan Bapak/Ibu siapa saya berbicara?",
    "Keluhan utamanya apa dan sudah sejak kapan?",
    "Apakah ada keluhan penyerta lain?",
    "Apakah ada riwayat penyakit serupa atau pengobatan sebelumnya?",
  ];

  return (
    <section className="card card-accent">
      <div className="section-head">
        <div>
          <h2 className="section-title">Anamnesis</h2>
          <p className="muted">Gali identitas, keluhan utama, RPS, RPD, RPK, dan riwayat sosial dengan empati.</p>
        </div>
        <span className="badge">{messages.filter((m) => m.role === "user").length} pertanyaan</span>
      </div>

      <div className="chat-log" ref={logRef}>
        {messages.length === 0 && (
          <div className="muted" style={{ padding: "24px 0", textAlign: "center" }}>
            Mulai menyapa pasien untuk membuka percakapan anamnesis.
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            <div>{m.content || (streaming && i === messages.length - 1 ? "Mengetik..." : "")}</div>
            {m._provider && (
              <div className="bubble-meta">
                {m._provider}{m._byok ? " · BYOK" : ""}
              </div>
            )}
          </div>
        ))}
      </div>

      {messages.length === 0 && (
        <div className="chip-wrap" style={{ marginBottom: 12 }}>
          {quickPrompts.map((q) => (
            <button key={q} type="button" className="chip" onClick={() => send(q)}>
              {q}
            </button>
          ))}
        </div>
      )}

      {error && <p className="feedback error" style={{ marginBottom: 10 }}>{error}</p>}

      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Tulis pertanyaan kepada pasien..."
          disabled={streaming}
          style={{ flex: 1 }}
        />
        {streaming ? (
          <button type="button" className="btn danger-ghost" onClick={() => abortRef.current?.abort()}>
            Hentikan
          </button>
        ) : (
          <button className="btn" disabled={!input.trim()}>Kirim</button>
        )}
      </form>

      <div className="step-footer">
        <button className="btn secondary" onClick={onBack}>← DD Awal</button>
        <button className="btn" onClick={onNext}>Lanjut ke DD Revisi 1 →</button>
      </div>
    </section>
  );
}
