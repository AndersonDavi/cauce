import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./ui";
import { CauceProvider } from "./estado/cauce";
import { App } from "./App";

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <CauceProvider>
      <App />
    </CauceProvider>
  </StrictMode>,
);
