import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { rememberAdSource } from "./lib/adSource";
import "./styles.css";

rememberAdSource();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
