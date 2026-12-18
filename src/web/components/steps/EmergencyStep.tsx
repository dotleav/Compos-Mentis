import { useState } from "react";
import type { ClientCase, EmergencyActionResult, FindingResult, ProviderId } from "@shared/types";
import { api } from "../../api/client";

interface EmergencyStepProps {
  kasus: ClientCase;
  forceProvider?: ProviderId;
  doneTindakan: string[];
  donePeriksa: string[];
  findings: FindingResult[];
  vitals: Record<string, string>;
  logs: EmergencyActionResult[];
  onAddFinding: (id: string, finding: FindingResult) => void;
  onAddAction: (res: EmergencyActionResult) => void;
  onBack: () => void;
  onNext: () => void;
}

export function EmergencyStep({
  kasus,
  forceProvider,
  doneTindakan,
  donePeriksa,
  findings,
  vitals,
  logs,
  onAddFinding,
  onAddAction,
  onBack,
  onNext,
}: EmergencyStepProps) {
  const [queryExam, setQueryExam] = useState("");
  const [queryAction, setQueryAction] = useState("");
  const [busyExam, setBusyExam] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState("");

  const ambang = kasus.kegawatdaruratan?.ambangStabil ?? 2;
  const benarCount = logs.filter((l) => l.hasil === "benar" && l.wajib).length;
  const stabil = benarCount >= ambang;

  const submitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = queryExam.trim();
    if (!q || busyExam) return;
    setError("");
    setBusyExam(true);
    try {
      const res = await api.emergencyExam({
        kategori: kasus.kategori,
        id: kasus.id,
        query: q,
        done: donePeriksa,
        forceProvider,
      });
      res.results.forEach((f, idx) => {
        const key = f.id || res.matched[idx] || `${q}-${idx}`;
        onAddFinding(key, f);
      });
      setQueryExam("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyExam(false);
    }
  };

  const submitAction = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = queryAction.trim();
    if (!q || busyAction) return;
    setError("");
    setBusyAction(true);
    try {
      const res = await api.emergencyAction({
        kategori: kasus.kategori,
        id: kasus.id,
        pesan: q,
        done: doneTindakan,
        forceProvider,
      });
      onAddAction(res);
      setQueryAction("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <section className="card card-accent">
      <div className="section-head">
        <div>
          <h2 className="section-title">Stabilisasi Kegawatdaruratan</h2>
          <p className="muted">{kasus.kegawatdaruratan?.kondisiAwal}</p>
        </div>
        <span className={`badge${stabil ? " ok" : " warn"}`}>
          {stabil ? "Stabil" : `${benarCount}/${ambang} tindakan wajib`}
        </span>
      </div>

      {Object.keys(vitals).length > 0 && (
        <div className="monitor-panel">
          <div className="label-caps" style={{ marginBottom: 8 }}>Monitor Vital</div>
          <div className="monitor-grid">
            {Object.entries(vitals).map(([k, v]) => (
              <div className="monitor-item" key={k}>
                <div className="monitor-label">{k}</div>
                <div className="monitor-val">{v}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <p className="feedback error" style={{ marginBottom: 12 }}>{error}</p>}

      <div className="split-2">
        <div>
          <div className="label-caps">Pemeriksaan Cepat (ABCDE)</div>
          <form className="row" onSubmit={submitExam} style={{ marginBottom: 12 }}>
            <input
              value={queryExam}
              onChange={(e) => setQueryExam(e.target.value)}
              placeholder="Contoh: jalan napas, SpO2, TD..."
              style={{ flex: 1 }}
            />
            <button className="btn secondary sm" disabled={busyExam || !queryExam.trim()}>
              {busyExam ? "..." : "Cek"}
            </button>
          </form>
          {findings.map((f, i) => (
            <div key={i} className={`finding-card${f.signifikan ? " signifikan" : ""}`}>
              <div className="finding-name">{f.nama}</div>
              <div style={{ fontSize: "0.86rem" }}>{f.temuan}</div>
            </div>
          ))}
          {!findings.length && <p className="muted">Belum ada pemeriksaan cepat dilakukan.</p>}
        </div>

        <div>
          <div className="label-caps">Tindakan Resusitasi / Stabilisasi</div>
          <form className="row" onSubmit={submitAction} style={{ marginBottom: 12 }}>
            <input
              value={queryAction}
              onChange={(e) => setQueryAction(e.target.value)}
              placeholder="Contoh: beri O2 NRM 15 L/menit..."
              style={{ flex: 1 }}
            />
            <button className="btn sm" disabled={busyAction || !queryAction.trim()}>
              {busyAction ? "..." : "Lakukan"}
            </button>
          </form>
          {logs.map((l, i) => (
            <div
              key={i}
              className={`finding-card${l.hasil === "benar" ? " signifikan" : ""}`}
              style={l.hasil === "kontraindikasi" ? { borderLeftColor: "var(--red)" } : undefined}
            >
              <div className="finding-name">
                {l.hasil === "benar" ? "✅ " : l.hasil === "kontraindikasi" ? "⛔ " : "ℹ️ "}
                {l.nama || "Tindakan"}
              </div>
              <div style={{ fontSize: "0.86rem" }}>{l.efek || l.alasan}</div>
            </div>
          ))}
          {!logs.length && <p className="muted">Belum ada tindakan stabilisasi dilakukan.</p>}
        </div>
      </div>

      <div className="step-footer">
        <button className="btn secondary" onClick={onBack}>← Kasus</button>
        <button className="btn" onClick={onNext}>
          {stabil ? "Lanjut ke DD Awal →" : "Lanjut (Lewati) →"}
        </button>
      </div>
    </section>
  );
}
