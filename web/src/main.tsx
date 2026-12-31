import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Page } from "./components.js";
import { createLoader, type View } from "./loader.js";
import "./styles.css";

function App() {
  const [view, setView] = useState<View>({ status: "loading" });
  const [openId, setOpenId] = useState<string | null>(null);
  const [load] = useState(() => createLoader((input, init) => fetch(input, init), setView));

  useEffect(() => {
    load();
  }, [load]);

  // Item IDs repeat between handovers, so an open item must not carry over.
  const reload = (date?: string) => {
    setOpenId(null);
    load(date);
  };

  return (
    <Page
      view={view}
      openId={openId}
      onToggle={(id) => setOpenId(openId === id ? null : id)}
      onDate={reload}
      onRetry={() => reload()}
    />
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
