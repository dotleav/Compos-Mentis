import type { ByokStatusResponse } from "@shared/types";

interface TopbarProps {
  isLight: boolean;
  byok: ByokStatusResponse | null;
  onHome: () => void;
  onToggleTheme: () => void;
  onOpenSettings: (tab?: "byok" | "general" | "dev") => void;
}

export function Topbar({ isLight, byok, onHome, onToggleTheme, onOpenSettings }: TopbarProps) {
  const hasByok = !!byok && byok.savedCount > 0;
  const pillLabel = hasByok
    ? byok.preferences.preferredProvider
      ? `BYOK · ${byok.preferences.preferredProvider}`
      : `BYOK · ${byok.savedCount} key`
    : "Server AI";

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" onClick={onHome} aria-label="Beranda Compos Mentis">
          <span className="brand-dot" aria-hidden="true" />
          Compos <span>Mentis</span>
        </button>
        <div className="topbar-actions">
          <button
            className={`ai-pill${hasByok ? " is-byok" : ""}`}
            onClick={() => onOpenSettings("byok")}
            title="Kelola API Key (BYOK)"
          >
            <span className="ai-pill-dot" aria-hidden="true" />
            {pillLabel}
          </button>
          <button className="icon-btn" onClick={onToggleTheme} title="Ganti tema" aria-label="Ganti tema">
            {isLight ? "☾" : "☀"}
          </button>
          <button className="icon-btn" onClick={() => onOpenSettings("byok")} title="Pengaturan" aria-label="Pengaturan">
            ⚙
          </button>
        </div>
      </div>
    </header>
  );
}
