import { useState } from "react";
import type { ClientCase, FindingResult, ProviderId } from "@shared/types";
import { api } from "../../api/client";

interface ExamStepProps {
  step: "pf" | "penunjang";
  kasus: ClientCase;
  doneIds: string[];
  findings: FindingResult[];
  forceProvider?: ProviderId;
  onAddFindings: (ids: string[], items: FindingResult[]) => void;
  onBack: () => void;
  onNext: () => void;
}

export function ExamStep({
  step,
  kasus,
  doneIds,
  findings,
  forceProvider,
  onAddFindings,
  onBack,
  onNext,
}: ExamStepProps) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isPf = step === "pf";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q || busy) return;
    setError("");
    setBusy(true);
    try {
      const res = await api.performExam({
        kategori: kasus.kategori,
        id: kasus.id,
        step,
        query: q,
        done: doneIds,
        forceProvider,
      });
      if (res.results.length > 0) {
        const ids = res.results.map((r, i) => r.id || res.matched[i] || `${q}-${i}`);
        onAddFindings(ids, res.results);
      } else {
        onAddFindings([], [{
          nama: q,
          temuan: "Tidak ada temuan relevan untuk permintaan ini.",
          signifikan: false,
          image: null,
        }]);
      }
      setQuery("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const suggestions = isPf
    ? ["tanda vital", "keadaan umum", "pemeriksaan toraks", "pemeriksaan abdomen"]
    : ["darah lengkap", "GDS", "EKG", "foto toraks"];

  return (
    <section className="card card-accent">
      <div className="section-head">
        <div>
          <h2 className="section-title">{isPf ? "Pemeriksaan Fisik" : "Pemeriksaan Penunjang"}</h2>
          <p className="muted">
            {isPf
              ? "Minta pemeriksaan tanda vital, status generalis, atau status lokalis yang terarah."
              : "Usulkan pemeriksaan laboratorium, pencitraan, atau tes diagnostik spesifik."}
          </p>
        </div>
        <span className="badge">{findings.length} hasil</span>
      </div>

      <form className="row" onSubmit={handleSubmit} style={{ marginBottom: 10 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isPf ? "Contoh: tekanan darah, auskultasi paru..." : "Contoh: darah lengkap, HbA1c, EKG..."}
          disabled={busy}
          style={{ flex: 1 }}
        />
        <button className="btn" disabled={busy || !query.trim()}>
          {busy ? "Memeriksa..." : "Minta Hasil"}
        </button>
      </form>

      <div className="chip-wrap" style={{ marginBottom: 14 }}>
        {suggestions.map((s) => (
          <button key={s} type="button" className="chip" onClick={() => setQuery(s)}>
            {s}
          </button>
        ))}
      </div>

      {error && <p className="feedback error" style={{ marginBottom: 10 }}>{error}</p>}

      <div>
        {findings.map((f, i) => (
          <div key={i} className={`finding-card${f.signifikan ? " signifikan" : ""}`}>
            <div className="finding-name">
              {f.signifikan ? "● " : ""}
              {f.nama}
              {f.wajibLapor ? <span className="badge warn" style={{ marginLeft: 8 }}>Wajib Lapor</span> : null}
            </div>
            <div style={{ fontSize: "0.88rem", whiteSpace: "pre-wrap" }}>{f.temuan}</div>
            {f.image && <img src={f.image} alt={f.nama} loading="lazy" />}
          </div>
        ))}
        {!findings.length && (
          <p className="muted" style={{ padding: "12px 0" }}>
            Belum ada {isPf ? "pemeriksaan fisik" : "pemeriksaan penunjang"} yang diminta.
          </p>
        )}
      </div>

      <div className="step-footer">
        <button className="btn secondary" onClick={onBack}>
          ← {isPf ? "DD Revisi 1" : "DD Revisi 2"}
        </button>
        <button className="btn" onClick={onNext}>
          {isPf ? "Lanjut ke DD Revisi 2 →" : "Lanjut ke Diagnosis Akhir →"}
        </button>
      </div>
    </section>
  );
}
