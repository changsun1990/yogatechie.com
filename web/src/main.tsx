import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { rememberAdSource } from "./lib/adSource";
import { unlockSoundOnFirstTap } from "./lib/sharedSound";
import "./styles.css";

rememberAdSource();
unlockSoundOnFirstTap();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
