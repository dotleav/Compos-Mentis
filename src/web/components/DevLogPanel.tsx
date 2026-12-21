import type { DevLogEntry } from "../api/client";

interface DevLogPanelProps {
  logs: DevLogEntry[];
  onClear: () => void;
  onClose: () => void;
}

export function DevLogPanel({ logs, onClear, onClose }: DevLogPanelProps) {
  return (
    <div className="dev-sheet">
      <div className="row between">
        <div className="row" style={{ gap: 8 }}>
          <strong style={{ fontSize: "0.78rem" }}>DEV LOG</strong>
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
