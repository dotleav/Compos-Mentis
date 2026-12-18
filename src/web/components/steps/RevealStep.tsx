import type { EmpathyResult, EvaluationResult, RxCard } from "@shared/types";

interface RevealStepProps {
  evaluation: EvaluationResult | null;
  empathy: EmpathyResult | null;
  revealData: Record<string, unknown> | null;
  rxList: RxCard[];
  edukasi: string;
  onNewSession: () => void;
}

export function RevealStep({
  evaluation,
  empathy,
  revealData,
  rxList,
  edukasi,
  onNewSession,
}: RevealStepProps) {
  const empathyItems = empathy
    ? [
        { label: "Menanyakan nama", ok: empathy.nama },
        { label: "Menanyakan pekerjaan", ok: empathy.pekerjaan },
        { label: "Menanyakan tempat tinggal", ok: empathy.tempatTinggal },
        { label: "Menanyakan pendamping", ok: empathy.pendamping },
      ]
    : [];
  const empathyScore = empathyItems.filter((i) => i.ok).length;

  const keyPlan =
    (typeof revealData?.tatalaksana === "string" && revealData.tatalaksana) ||
    (Array.isArray(revealData?.tatalaksana) ? revealData.tatalaksana.join("\n") : "");
  const keyEdu =
    (typeof revealData?.edukasi === "string" && revealData.edukasi) ||
    (Array.isArray(revealData?.edukasi) ? revealData.edukasi.join("\n") : "");
  const pembahasan =
    (typeof revealData?.pembahasan === "string" && revealData.pembahasan) || "";

  return (
    <section className="card card-accent">
      <div className="section-head">
        <div>
          <h2 className="section-title">Kunci Jawaban &amp; Evaluasi</h2>
          <p className="muted">Ringkasan penilaian diagnosis, empati, dan perbandingan tatalaksana.</p>
        </div>
        <button className="btn" onClick={onNewSession}>Sesi Baru →</button>
      </div>

      {evaluation && (
        <div className="split-2" style={{ marginBottom: 16 }}>
          <div className="answer-box key">
            <div className="label-caps">Diagnosis Kerja</div>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>
              {evaluation.dk.correct ? "✅ Benar" : "❌ Belum Tepat"}
            </div>
            <div className="muted">Jawaban Anda: <strong>{evaluation.dk.pilihan || "-"}</strong></div>
            <div>Kunci: <strong>{evaluation.dk.benar}</strong></div>
          </div>

          <div className="answer-box">
            <div className="label-caps">Diagnosis Banding</div>
            {evaluation.db.result.length > 0 ? (
              <div className="chip-wrap" style={{ marginBottom: 8 }}>
                {evaluation.db.result.map((r) => (
                  <span key={r.opsi} className={`chip ${r.benar ? "correct" : "incorrect"}`}>
                    {r.benar ? "✓" : "×"} {r.opsi}
                  </span>
                ))}
              </div>
            ) : (
              <p className="muted" style={{ marginBottom: 6 }}>Tidak ada DD yang dipilih.</p>
            )}
            {evaluation.db.missed.length > 0 && (
              <div className="muted" style={{ fontSize: "0.78rem" }}>
                Terlewat: {evaluation.db.missed.join(", ")}
              </div>
            )}
          </div>
        </div>
      )}

      {empathy && (
        <div className="answer-box" style={{ marginBottom: 16 }}>
          <div className="row between" style={{ marginBottom: 8 }}>
            <div className="label-caps" style={{ marginBottom: 0 }}>Skor Empati &amp; Rapport</div>
            <span className="badge ok">{empathyScore}/4</span>
          </div>
          <div className="chip-wrap">
            {empathyItems.map((item) => (
              <span key={item.label} className={`chip ${item.ok ? "correct" : "incorrect"}`}>
                {item.ok ? "✓" : "×"} {item.label}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="split-2" style={{ marginBottom: 16 }}>
        <div className="answer-box">
          <div className="label-caps">Resep Anda</div>
          {rxList.some((r) => r.invocatio.trim())
            ? rxList
                .filter((r) => r.invocatio.trim())
                .map((r) => `R/ ${r.invocatio}${r.signatura ? ` — ${r.signatura}` : ""}`)
                .join("\n")
            : "(kosong)"}
        </div>
        <div className="answer-box key">
          <div className="label-caps">Kunci Tatalaksana</div>
          {keyPlan || "(tidak tersedia di data kasus)"}
        </div>
      </div>

      <div className="split-2">
        <div className="answer-box">
          <div className="label-caps">Edukasi Anda</div>
          {edukasi.trim() || "(kosong)"}
        </div>
        <div className="answer-box key">
          <div className="label-caps">Kunci Edukasi</div>
          {keyEdu || "(tidak tersedia di data kasus)"}
        </div>
      </div>

      {pembahasan && (
        <div className="answer-box" style={{ marginTop: 16 }}>
          <div className="label-caps">Pembahasan Kasus</div>
          {pembahasan}
        </div>
      )}

      <div className="step-footer" style={{ justifyContent: "flex-end" }}>
        <button className="btn" onClick={onNewSession}>Kembali ke Daftar Stase →</button>
      </div>
    </section>
  );
}
