import { STASE_LABELS } from "@shared/constants";
import type { ClientCase } from "@shared/types";

interface ReadCaseStepProps {
  kasus: ClientCase;
  onNext: () => void;
}

export function ReadCaseStep({ kasus, onNext }: ReadCaseStepProps) {
  return (
    <section className="card card-accent">
      <div className="section-head">
        <div>
          <span className="badge ok" style={{ display: "inline-block", marginBottom: 8 }}>
            {STASE_LABELS[kasus.kategori] || kasus.kategori}
          </span>
          <h2 className="section-title" style={{ fontSize: "1.15rem" }}>
            {kasus.judul || "Skenario Kasus OSCE"}
          </h2>
        </div>
        {kasus.kegawatdaruratan && (
          <span className="badge warn">Kegawatdaruratan</span>
        )}
      </div>

      <div className="answer-box" style={{ lineHeight: 1.65 }}>
        {kasus.skenarioAwal || "Pasien datang ke fasilitas kesehatan dengan keluhan yang perlu Anda gali melalui anamnesis terstruktur."}
      </div>

      <div className="step-footer" style={{ justifyContent: "flex-end" }}>
        <button className="btn" onClick={onNext}>
          {kasus.kegawatdaruratan ? "Mulai Stabilisasi →" : "Mulai Anamnesis →"}
        </button>
      </div>
    </section>
  );
}
