import type { ProviderId } from "@shared/types";
import type { DevLogEntry } from "../api/client";

interface DevLogPanelProps {
  logs: DevLogEntry[];
  forceProvider: ProviderId | "";
  onForceProvider: (p: ProviderId | "") => void;
  onClear: () => void;
  onClose: () => void;
}

const ALL_PROVIDERS: ProviderId[] = [
  "groq", "cerebras", "gemini", "openrouter", "classai", "mistral", "nvidia",
  "deepseek", "huggingface", "cloudflare", "ollama-cloud", "ollama",
];

export function DevLogPanel({ logs, forceProvider, onForceProvider, onClear, onClose }: DevLogPanelProps) {
  return (
    <div className="dev-sheet">
      <div className="row between">
        <div className="row" style={{ gap: 8 }}>
          <strong style={{ fontSize: "0.78rem" }}>DEV LOG</strong>
          <select
            value={forceProvider}
            onChange={(e) => onForceProvider(e.target.value as ProviderId | "")}
            style={{ width: "auto", padding: "4px 8px", fontSize: "0.72rem" }}
          >
            <option value="">Auto (fallback)</option>
            {ALL_PROVIDERS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <button className="btn secondary sm" onClick={onClear}>Bersihkan</button>
        </div>
        <button className="btn secondary sm" onClick={onClose}>Tutup ✕</button>
      </div>
      <div className="dev-list">
        {!logs.length && <p className="muted" style={{ fontSize: "0.74rem", paddingTop: 8 }}>Belum ada pemanggilan API.</p>}
        {logs.map((l, idx) => (
          <div key={idx} className={`dev-row ${l.status === "OK" ? "ok" : "fail"}`}>
            <span className="muted">{l.time}</span>
            <span>{l.endpoint}</span>
            <span className="dev-prov">{l.status === "OK" ? l.provider ?? "-" : "GAGAL"}</span>
            <span>{l.latency}ms</span>
          </div>
        ))}
      </div>
    </div>
  );
}
