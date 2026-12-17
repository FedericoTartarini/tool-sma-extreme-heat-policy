import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import { installChunkReloadHandler } from "@/lib/chunkReload";

installChunkReloadHandler();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
