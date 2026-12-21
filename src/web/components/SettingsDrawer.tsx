import { useEffect, useState } from "react";
import type { ProviderHealthItem } from "@shared/types";
import { api } from "../api/client";

interface SettingsDrawerProps {
  open: boolean;
  tab: "general" | "dev";
  isLight: boolean;
  devModeOpen: boolean;
  onTabChange: (tab: "general" | "dev") => void;
  onClose: () => void;
  onToggleTheme: () => void;
  onToggleDev: () => void;
}

export function SettingsDrawer(props: SettingsDrawerProps) {
  const [health, setHealth] = useState<ProviderHealthItem[] | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  useEffect(() => {
    document.body.classList.toggle("drawer-open", props.open);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && props.open) props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("drawer-open");
    };
  }, [props.open, props.onClose]);

  const checkHealth = async () => {
    setLoadingHealth(true);
    try {
      const res = await api.getProviderHealth();
      setHealth(res.providers);
    } finally {
      setLoadingHealth(false);
    }
  };

  return (
    <>
      <div className={`drawer-overlay${props.open ? " show" : ""}`} onClick={props.onClose} />
      <aside className={`drawer${props.open ? " show" : ""}`} aria-label="Pengaturan">
        <div className="drawer-head">
          <div>
            <h3>Pengaturan</h3>
            <p className="muted" style={{ fontSize: "0.78rem" }}>Tampilan &amp; Developer</p>
          </div>
          <button className="icon-btn" onClick={props.onClose} aria-label="Tutup">✕</button>
        </div>
        <div className="drawer-tabs">
          {(["general", "dev"] as const).map((t) => (
            <button
              key={t}
              className={`drawer-tab${props.tab === t ? " active" : ""}`}
              onClick={() => props.onTabChange(t)}
            >
              {t === "general" ? "Umum" : "Developer"}
            </button>
          ))}
        </div>
        <div className="drawer-body">
          {props.tab === "general" && (
            <div className="settings-row">
              <div>
                <div style={{ fontSize: "0.88rem", fontWeight: 500 }}>
                  {props.isLight ? "Tema Terang" : "Tema Gelap"}
                </div>
                <div className="muted" style={{ fontSize: "0.74rem" }}>
                  Nyaman untuk sesi belajar malam atau siang
                </div>
              </div>
              <button
                className={`switch${props.isLight ? " on" : ""}`}
                role="switch"
                aria-checked={props.isLight}
                onClick={props.onToggleTheme}
              />
            </div>
          )}
          {props.tab === "dev" && (
            <div>
              <div className="settings-row">
                <div>
                  <div style={{ fontSize: "0.88rem", fontWeight: 500 }}>Dev Log Panel</div>
                  <div className="muted" style={{ fontSize: "0.74rem" }}>
                    Pantau latensi dan status pemanggilan API
                  </div>
                </div>
                <button
                  className={`switch${props.devModeOpen ? " on" : ""}`}
                  role="switch"
                  aria-checked={props.devModeOpen}
                  onClick={props.onToggleDev}
                />
              </div>
              <div className="card" style={{ padding: 14, marginTop: 12 }}>
                <div className="section-title" style={{ fontSize: "0.82rem", marginBottom: 8 }}>
                  Status Classai Router
                </div>
                {health && (
                  <div className="chip-wrap" style={{ marginBottom: 10 }}>
                    {health.map((h) => (
                      <span key={h.name} className={`badge${h.coolingDown ? " warn" : h.configured ? " ok" : ""}`}>
                        {h.label} ({h.defaultModel}){h.coolingDown ? " · cooling" : h.configured ? " · aktif" : " · belum dikonfigurasi"}
                      </span>
                    ))}
                  </div>
                )}
                <button className="btn secondary full sm" disabled={loadingHealth} onClick={checkHealth}>
                  {loadingHealth ? "Memeriksa..." : "Cek Status API"}
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
