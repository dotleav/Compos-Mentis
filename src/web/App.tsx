import { useEffect, useState } from "react";
import type { ByokStatusResponse, ClientCase, ProviderId, RiwayatEntry } from "@shared/types";
import { api, onDevLog, type DevLogEntry } from "./api/client";
import { DevLogPanel } from "./components/DevLogPanel";
import { LandingView } from "./components/LandingView";
import { SessionView } from "./components/SessionView";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { Topbar } from "./components/Topbar";

const STORAGE_THEME = "cm_v2_theme";
const STORAGE_RIWAYAT = "cm_v2_riwayat";

function loadRiwayat(): RiwayatEntry[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_RIWAYAT) || "[]") as RiwayatEntry[];
  } catch {
    return [];
  }
}

export function App() {
  const [isLight, setIsLight] = useState(() => localStorage.getItem(STORAGE_THEME) === "light");
  const [byok, setByok] = useState<ByokStatusResponse | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"byok" | "general" | "dev">("byok");

  const [devOpen, setDevOpen] = useState(false);
  const [devLogs, setDevLogs] = useState<DevLogEntry[]>([]);
  const [forceProvider, setForceProvider] = useState<ProviderId | "">("");

  const [activeCase, setActiveCase] = useState<ClientCase | null>(null);
  const [ddMaster, setDdMaster] = useState<string[]>([]);
  const [riwayat, setRiwayat] = useState<RiwayatEntry[]>(loadRiwayat);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", isLight ? "light" : "dark");
    localStorage.setItem(STORAGE_THEME, isLight ? "light" : "dark");
  }, [isLight]);

  useEffect(() => {
    api.byok.status().then(setByok).catch(() => {});
    api.getDdMaster().then(setDdMaster).catch(() => {});
    return onDevLog((entry) => {
      setDevLogs((prev) => [entry, ...prev].slice(0, 60));
    });
  }, []);

  const handleStart = async (kategoriList: string[]) => {
    const kasus = await api.getRandomCase(kategoriList);
    setActiveCase(kasus);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleFinishSession = (entry: RiwayatEntry) => {
    setRiwayat((prev) => {
      const next = [entry, ...prev].slice(0, 50);
      localStorage.setItem(STORAGE_RIWAYAT, JSON.stringify(next));
      return next;
    });
  };

  const handleClearRiwayat = () => {
    setRiwayat([]);
    localStorage.removeItem(STORAGE_RIWAYAT);
  };

  return (
    <>
      <Topbar
        isLight={isLight}
        byok={byok}
        onHome={() => setActiveCase(null)}
        onToggleTheme={() => setIsLight((v) => !v)}
        onOpenSettings={(tab = "byok") => {
          setDrawerTab(tab);
          setDrawerOpen(true);
        }}
      />

      {activeCase ? (
        <SessionView
          kasus={activeCase}
          ddMaster={ddMaster}
          forceProvider={forceProvider || undefined}
          onFinishSession={handleFinishSession}
          onExit={() => setActiveCase(null)}
        />
      ) : (
        <LandingView
          riwayat={riwayat}
          onStart={handleStart}
          onClearRiwayat={handleClearRiwayat}
        />
      )}

      <SettingsDrawer
        open={drawerOpen}
        tab={drawerTab}
        isLight={isLight}
        devModeOpen={devOpen}
        byok={byok}
        onTabChange={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        onToggleTheme={() => setIsLight((v) => !v)}
        onToggleDev={() => setDevOpen((v) => !v)}
        onByokChange={setByok}
      />

      {devOpen && (
        <DevLogPanel
          logs={devLogs}
          forceProvider={forceProvider}
          onForceProvider={setForceProvider}
          onClear={() => setDevLogs([])}
          onClose={() => setDevOpen(false)}
        />
      )}
    </>
  );
}
