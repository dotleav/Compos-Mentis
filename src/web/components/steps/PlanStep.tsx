import type { RxCard } from "@shared/types";

interface PlanStepProps {
  rxList: RxCard[];
  edukasi: string;
  onChangeRx: (list: RxCard[]) => void;
  onChangeEdukasi: (val: string) => void;
  onBack: () => void;
  onSubmit: () => void;
  submitting: boolean;
}

export function PlanStep({
  rxList,
  edukasi,
  onChangeRx,
  onChangeEdukasi,
  onBack,
  onSubmit,
  submitting,
}: PlanStepProps) {
  const addRx = () => {
    onChangeRx([...rxList, { id: Date.now(), invocatio: "", signatura: "" }]);
  };

  const updateRx = (id: number, field: "invocatio" | "signatura", value: string) => {
    onChangeRx(rxList.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const removeRx = (id: number) => {
    onChangeRx(rxList.filter((r) => r.id !== id));
  };

  return (
    <section className="card card-accent">
      <div className="section-head">
        <div>
          <h2 className="section-title">Tatalaksana &amp; Edukasi</h2>
          <p className="muted">Susun resep (R/) lengkap dengan signatura serta poin edukasi utama untuk pasien.</p>
        </div>
        <button type="button" className="btn secondary sm" onClick={addRx}>+ Tambah R/</button>
      </div>

      <div className="label-caps">Resep Obat / Terapi (R/)</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
        {rxList.map((rx, idx) => (
          <div key={rx.id} className="finding-card" style={{ marginBottom: 0 }}>
            <div className="row between" style={{ marginBottom: 8 }}>
              <span className="finding-name">R/ #{idx + 1}</span>
              {rxList.length > 1 && (
                <button type="button" className="btn danger-ghost sm" onClick={() => removeRx(rx.id)}>
                  Hapus
                </button>
              )}
            </div>
            <div className="split-2">
              <input
                value={rx.invocatio}
                onChange={(e) => updateRx(rx.id, "invocatio", e.target.value)}
                placeholder="Nama obat, sediaan, dosis, jumlah (No. X)"
              />
              <input
                value={rx.signatura}
                onChange={(e) => updateRx(rx.id, "signatura", e.target.value)}
                placeholder="Signatura (contoh: S 3 dd 1 tab pc)"
              />
            </div>
          </div>
        ))}
      </div>

      <div className="label-caps">Edukasi &amp; Rencana Tindak Lanjut</div>
      <textarea
        rows={5}
        value={edukasi}
        onChange={(e) => onChangeEdukasi(e.target.value)}
        placeholder="Tuliskan penjelasan penyakit, modifikasi gaya hidup, tanda bahaya (red flags), dan jadwal kontrol..."
      />

      <div className="step-footer">
        <button className="btn secondary" onClick={onBack}>← Diagnosis Akhir</button>
        <button className="btn" disabled={submitting} onClick={onSubmit}>
          {submitting ? "Menilai..." : "Lihat Kunci Jawaban →"}
        </button>
      </div>
    </section>
  );
}
