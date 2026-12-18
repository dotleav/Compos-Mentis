import { useEffect, useState } from "react";
import type { ByokStatusResponse, ProviderHealthItem } from "@shared/types";
import { api } from "../api/client";
import { ByokPanel } from "./ByokPanel";

interface SettingsDrawerProps {
  open: boolean;
  tab: "byok" | "general" | "dev";
  isLight: boolean;
  devModeOpen: boolean;
  byok: ByokStatusResponse | null;
  onTabChange: (tab: "byok" | "general" | "dev") => void;
  onClose: () => void;
  onToggleTheme: () => void;
  onToggleDev: () => void;
  onByokChange: (s: ByokStatusResponse) => void;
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
            <p className="muted" style={{ fontSize: "0.78rem" }}>API Key (BYOK), Tampilan, &amp; Developer</p>
          </div>
          <button className="icon-btn" onClick={props.onClose} aria-label="Tutup">✕</button>
        </div>
        <div className="drawer-tabs">
          {(["byok", "general", "dev"] as const).map((t) => (
            <button
              key={t}
              className={`drawer-tab${props.tab === t ? " active" : ""}`}
              onClick={() => props.onTabChange(t)}
            >
              {t === "byok" ? "API Key" : t === "general" ? "Umum" : "Developer"}
            </button>
          ))}
        </div>
        <div className="drawer-body">
          {props.tab === "byok" && <ByokPanel status={props.byok} onChange={props.onByokChange} />}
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
                    Pantau latensi, provider aktif, dan paksa provider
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
                  Status Provider Server
                </div>
                {health && (
                  <div className="chip-wrap" style={{ marginBottom: 10 }}>
                    {health.map((h) => (
                      <span key={h.name} className={`badge${h.coolingDown ? " warn" : h.configured || h.byokSaved ? " ok" : ""}`}>
                        {h.label}{h.byokSaved ? " · BYOK" : ""}{h.coolingDown ? " · cooling" : ""}
                      </span>
                    ))}
                  </div>
                )}
                <button className="btn secondary full sm" disabled={loadingHealth} onClick={checkHealth}>
                  {loadingHealth ? "Memeriksa..." : "Cek Status Provider"}
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
