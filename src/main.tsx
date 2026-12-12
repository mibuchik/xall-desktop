import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { QuickEntry } from "./components/QuickEntry";
import { getStrings } from "./lib/i18n";
import type { QuickAppearance, QuickEntryBridge } from "./lib/types";
import "./styles/tokens.css";

function QuickWindow({ bridge }: { bridge: QuickEntryBridge }) {
  const [appearance, setAppearance] = useState<QuickAppearance>();
  useEffect(() => {
    let mounted = true;
    void bridge.getAppearance().then((settings) => {
      if (!mounted) return;
      const { theme, language } = settings;
      document.documentElement.dataset.theme = theme;
      document.documentElement.lang = language;
      document.querySelector('meta[name="color-scheme"]')?.setAttribute(
        "content", theme === "warm-paper" ? "light" : theme === "system" ? "light dark" : "dark",
      );
      setAppearance(settings);
    });
    return () => { mounted = false; };
  }, [bridge]);
  if (!appearance) return null;
  return (
    <QuickEntry
      t={getStrings(appearance.language)}
      defaultModel={appearance.defaultModel}
      defaultEffort={appearance.defaultEffort}
      onPromote={(payload) => void bridge.submit(payload)}
      onClose={() => void bridge.close()}
    />
  );
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      {window.xallQuick ? <QuickWindow bridge={window.xallQuick} /> : <App />}
    </StrictMode>,
  );
}
