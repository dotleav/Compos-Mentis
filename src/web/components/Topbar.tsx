interface TopbarProps {
  isLight: boolean;
  onHome: () => void;
  onToggleTheme: () => void;
  onOpenSettings: (tab?: "general" | "dev") => void;
}

export function Topbar({ isLight, onHome, onToggleTheme, onOpenSettings }: TopbarProps) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" onClick={onHome} aria-label="Beranda Compos Mentis">
          <span className="brand-dot" aria-hidden="true" />
          Compos <span>Mentis</span>
        </button>
        <div className="topbar-actions">
          <button
            className="ai-pill"
            onClick={() => onOpenSettings("dev")}
            title="Status API Classai Router"
          >
            <span className="ai-pill-dot" aria-hidden="true" />
            Classai Router
          </button>
          <button className="icon-btn" onClick={onToggleTheme} title="Ganti tema" aria-label="Ganti tema">
            {isLight ? "☾" : "☀"}
          </button>
          <button className="icon-btn" onClick={() => onOpenSettings("general")} title="Pengaturan" aria-label="Pengaturan">
            ⚙
          </button>
        </div>
      </div>
    </header>
  );
}
