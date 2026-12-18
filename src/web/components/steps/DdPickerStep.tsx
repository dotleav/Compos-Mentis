import { useMemo, useState } from "react";

interface DdPickerStepProps {
  title: string;
  subtitle: string;
  ddMaster: string[];
  dk: string;
  db: string[];
  maxDb?: number;
  onChangeDk: (val: string) => void;
  onToggleDb: (val: string) => void;
  onBack: () => void;
  onNext: () => void;
  nextLabel?: string;
}

export function DdPickerStep({
  title,
  subtitle,
  ddMaster,
  dk,
  db,
  maxDb = 4,
  onChangeDk,
  onToggleDb,
  onBack,
  onNext,
  nextLabel = "Lanjut →",
}: DdPickerStepProps) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ddMaster.slice(0, 48);
    return ddMaster.filter((item) => item.toLowerCase().includes(q)).slice(0, 60);
  }, [ddMaster, search]);

  return (
    <section className="card card-accent">
      <div className="section-head">
        <div>
          <h2 className="section-title">{title}</h2>
          <p className="muted">{subtitle}</p>
        </div>
        <span className="badge ok">DB: {db.length}/{maxDb}</span>
      </div>

      <div className="split-2" style={{ marginBottom: 16 }}>
        <div>
          <div className="label-caps">Diagnosis Kerja (Utama)</div>
          <input
            list="dd-master-list"
            value={dk}
            onChange={(e) => onChangeDk(e.target.value)}
            placeholder="Ketik atau pilih diagnosis kerja..."
          />
          <datalist id="dd-master-list">
            {ddMaster.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
        <div>
          <div className="label-caps">Diagnosis Banding Terpilih</div>
          {db.length > 0 ? (
            <div className="chip-wrap">
              {db.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="chip selected"
                  onClick={() => onToggleDb(item)}
                  title="Klik untuk hapus"
                >
                  {item} ×
                </button>
              ))}
            </div>
          ) : (
            <p className="muted" style={{ paddingTop: 8 }}>Pilih hingga {maxDb} diagnosis banding di bawah.</p>
          )}
        </div>
      </div>

      <div className="label-caps">Cari Daftar Diagnosis</div>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Filter diagnosis (contoh: demam, nyeri dada, asma...)"
        style={{ marginBottom: 12 }}
      />

      <div className="chip-wrap" style={{ maxHeight: 220, overflowY: "auto", padding: "2px 0" }}>
        {filtered.map((item) => {
          const isSelected = db.includes(item);
          const isDk = dk === item;
          return (
            <button
              key={item}
              type="button"
              className={`chip${isSelected ? " selected" : ""}`}
              onClick={() => {
                if (!dk) {
                  onChangeDk(item);
                } else if (!isDk && (isSelected || db.length < maxDb)) {
                  onToggleDb(item);
                }
              }}
              style={isDk ? { borderColor: "var(--accent)", fontWeight: 600 } : undefined}
            >
              {isDk ? "★ " : isSelected ? "✓ " : ""}
              {item}
            </button>
          );
        })}
      </div>

      <div className="step-footer">
        <button className="btn secondary" onClick={onBack}>← Kembali</button>
        <button className="btn" disabled={!dk.trim()} onClick={onNext}>{nextLabel}</button>
      </div>
    </section>
  );
}
