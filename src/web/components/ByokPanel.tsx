import { useState } from "react";
import type { ByokProviderId, ByokProviderStatus, ByokStatusResponse, ProviderId } from "@shared/types";
import { api } from "../api/client";

interface ByokPanelProps {
  status: ByokStatusResponse | null;
  onChange: (next: ByokStatusResponse) => void;
}

function ProviderCard({ p, onUpdated }: { p: ByokProviderStatus; onUpdated: (s: ByokStatusResponse) => void }) {
  const [values, setValues] = useState<Record<string, string>>({ model: p.model || "" });
  const [showPw, setShowPw] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<"save" | "test" | "remove" | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; kind: "ok" | "error" | "muted" } | null>(null);

  const handleSave = async () => {
    setBusy("save");
    setFeedback({ text: "Menyimpan...", kind: "muted" });
    try {
      const res = await api.byok.save(p.id, values);
      onUpdated(res.status);
      setValues({ model: res.status.providers[p.id].model || "" });
      setFeedback({ text: "Tersimpan & terenkripsi.", kind: "ok" });
    } catch (err) {
      setFeedback({ text: (err as Error).message, kind: "error" });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    setBusy("test");
    setFeedback({ text: "Menguji koneksi...", kind: "muted" });
    try {
      const res = await api.byok.test(p.id, values);
      if (!res.ok) throw new Error(res.error || "Tes gagal.");
      setFeedback({ text: `Terhubung · ${res.latencyMs}ms · ${res.model}`, kind: "ok" });
    } catch (err) {
      setFeedback({ text: (err as Error).message, kind: "error" });
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async () => {
    setBusy("remove");
    try {
      const res = await api.byok.remove(p.id);
      onUpdated(res.status);
      setValues({ model: "" });
      setFeedback(null);
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className={`byok-card${p.saved ? " saved" : ""}`}>
      <div className="byok-head">
        <div>
          <div className="byok-name">{p.label}</div>
          <a className="byok-link" href={p.docsUrl} target="_blank" rel="noopener noreferrer">
            Dapatkan key ↗
          </a>
        </div>
        {p.saved ? (
          <span className={`badge ${p.decryptError ? "warn" : "ok"}`}>
            {p.decryptError ? "simpan ulang" : `aktif ${p.hint ?? ""}`}
          </span>
        ) : (
          <span className="badge">{p.freeTier}</span>
        )}
      </div>
      <div className="byok-body">
        {p.fields.map((f) => {
          const isPw = f.type === "password";
          const shown = !!showPw[f.key];
          return (
            <div className="byok-field" key={f.key}>
              <label>{f.label}</label>
              <div className={isPw ? "pw-wrap" : undefined}>
                <input
                  type={isPw && !shown ? "password" : "text"}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  placeholder={p.saved ? `Isi untuk ganti (${p.hint ?? "tersimpan"})` : f.placeholder}
                  autoComplete="off"
                  spellCheck={false}
                />
                {isPw && (
                  <button
                    type="button"
                    className="pw-btn"
                    onClick={() => setShowPw((prev) => ({ ...prev, [f.key]: !prev[f.key] }))}
                    aria-label="Tampilkan/sembunyikan key"
                  >
                    {shown ? "🙈" : "👁"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <div className="byok-field">
          <label>Model Kustom <span className="muted">(opsional)</span></label>
          <input
            type="text"
            value={values.model ?? ""}
            onChange={(e) => setValues((prev) => ({ ...prev, model: e.target.value }))}
            placeholder={`Default: ${p.defaultModel}`}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn secondary sm" style={{ flex: 1 }} disabled={!!busy} onClick={handleTest}>
            {busy === "test" ? "Menguji..." : "Test"}
          </button>
          <button className="btn sm" style={{ flex: 1 }} disabled={!!busy} onClick={handleSave}>
            {busy === "save" ? "Menyimpan..." : "Simpan"}
          </button>
          {p.saved && (
            <button className="btn danger-ghost sm" disabled={!!busy} onClick={handleRemove}>
              Hapus
            </button>
          )}
        </div>
        {feedback && <div className={`feedback ${feedback.kind}`}>{feedback.text}</div>}
      </div>
    </article>
  );
}

export function ByokPanel({ status, onChange }: ByokPanelProps) {
  if (!status) return <p className="muted">Memuat status provider...</p>;
  if (!status.configured) {
    return (
      <div className="card" style={{ padding: 14 }}>
        <div className="section-title" style={{ marginBottom: 6 }}>BYOK Belum Aktif</div>
        <p className="muted" style={{ fontSize: "0.78rem" }}>
          Set <code>SESSION_SECRET</code> dan <code>KEY_ENCRYPTION_SECRET</code> di <code>.env</code> server untuk menyimpan API key terenkripsi.
        </p>
      </div>
    );
  }

  const entries = Object.values(status.providers) as ByokProviderStatus[];
  const updatePref = async (patch: { preferredProvider?: ProviderId | ""; fallbackToServer?: boolean }) => {
    const res = await api.byok.updatePrefs(patch);
    onChange({ ...status, preferences: res.preferences });
  };

  const clearAll = async () => {
    if (!confirm("Hapus semua API key BYOK yang tersimpan di browser ini?")) return;
    const res = await api.byok.clearAll();
    onChange(res.status);
  };

  return (
    <div>
      <p className="muted" style={{ fontSize: "0.78rem", marginBottom: 14 }}>
        Simpan API key milikmu sendiri agar panggilan AI memakai kuota pribadimu. Terenkripsi AES-256-GCM khusus browser ini.
      </p>

      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <label className="muted" style={{ display: "block", fontSize: "0.75rem", marginBottom: 6 }}>
          Provider Utama
        </label>
        <select
          value={status.preferences.preferredProvider}
          onChange={(e) => updatePref({ preferredProvider: e.target.value as ProviderId | "" })}
        >
          <option value="">Otomatis (BYOK → Server)</option>
          {entries.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}{p.saved ? " (BYOK)" : ""}
            </option>
          ))}
          <option value="ollama">Ollama (Lokal)</option>
        </select>
        <div className="settings-row" style={{ paddingBottom: 0, marginTop: 8 }}>
          <div>
            <div style={{ fontSize: "0.84rem", fontWeight: 500 }}>Fallback ke Server</div>
            <div className="muted" style={{ fontSize: "0.72rem" }}>Pakai kuota server bila semua BYOK gagal</div>
          </div>
          <button
            className={`switch${status.preferences.fallbackToServer ? " on" : ""}`}
            role="switch"
            aria-checked={status.preferences.fallbackToServer}
            onClick={() => updatePref({ fallbackToServer: !status.preferences.fallbackToServer })}
          />
        </div>
      </div>

      {entries.map((p) => (
        <ProviderCard key={p.id as ByokProviderId} p={p} onUpdated={onChange} />
      ))}

      {status.savedCount > 0 && (
        <button className="btn danger-ghost full" onClick={clearAll}>
          Hapus Semua Key Tersimpan
        </button>
      )}
    </div>
  );
}
