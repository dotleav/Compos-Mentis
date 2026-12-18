import { useEffect, useState } from "react";
import { STASE_LABELS } from "@shared/constants";
import type { RiwayatEntry } from "@shared/types";
import { api } from "../api/client";

interface LandingViewProps {
  riwayat: RiwayatEntry[];
  onStart: (kategoriList: string[]) => Promise<void>;
  onClearRiwayat: () => void;
}

export function LandingView({ riwayat, onStart, onClearRiwayat }: LandingViewProps) {
  const [cats, setCats] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getCategories().then((list) => {
      setCats(list);
      setSelected(new Set(list));
    }).catch((err) => setError((err as Error).message));
  }, []);

  const toggle = (c: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(c) ? next.delete(c) : next.add(c);
      return next;
    });
  };

  const allSelected = cats.length > 0 && selected.size === cats.length;
  const total = riwayat.length;
  const pct = total ? Math.round((riwayat.filter((r) => r.dkBenar).length / total) * 100) : 0;

  const handleStart = async () => {
    if (!selected.size) {
      setError("Pilih minimal satu kategori.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await onStart([...selected]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="container">
      <h1 className="hero-title">Compos <span>Mentis</span></h1>
      <p className="hero-sub">
        Simulator Clinical Reasoning &amp; OSCE berbasis AI — latih anamnesis streaming, pemeriksaan fisik, penunjang, diagnosis, dan tatalaksana.
      </p>

      {total > 0 && (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-val">{total}</div>
            <div className="stat-lbl">Sesi Selesai</div>
          </div>
          <div className="stat-card">
            <div className="stat-val">{pct}%</div>
            <div className="stat-lbl">Diagnosis Benar</div>
          </div>
        </div>
      )}

      <section className="card card-accent">
        <div className="section-head">
          <h2 className="section-title">Pilih Stase</h2>
          <button
            className="btn secondary sm"
            onClick={() => setSelected(allSelected ? new Set() : new Set(cats))}
          >
            {allSelected ? "Batalkan Semua" : "Pilih Semua"}
          </button>
        </div>

        <div className="cat-grid">
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              className={`cat-tile${selected.has(c) ? " selected" : ""}`}
              onClick={() => toggle(c)}
            >
              <span className="cat-box">{selected.has(c) ? "✓" : ""}</span>
              <span className="cat-label">{STASE_LABELS[c] || c}</span>
            </button>
          ))}
        </div>

        {error && <p className="feedback error" style={{ marginTop: 12 }}>{error}</p>}

        <button className="btn full" style={{ marginTop: 18, padding: "13px 18px" }} disabled={loading || !cats.length} onClick={handleStart}>
          {loading ? "Menyiapkan Kasus..." : "Mulai Sesi →"}
        </button>
      </section>

      {total > 0 && (
        <section className="card">
          <div className="section-head">
            <h2 className="section-title">Riwayat Latihan</h2>
            <button className="btn danger-ghost sm" onClick={onClearRiwayat}>Hapus</button>
          </div>
          {riwayat.slice(0, 8).map((r, i) => (
            <div className="riwayat-row" key={i}>
              <div>
                <strong>{r.dkBenar ? "✅" : "❌"} {r.judulKasus}</strong>
                <div className="muted" style={{ fontSize: "0.74rem" }}>
                  Empati {r.empatiScore}/4 · {Math.round(r.durasiDetik / 60)} menit
                </div>
              </div>
              <span className="badge">{new Date(r.tanggal).toLocaleDateString("id-ID")}</span>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
