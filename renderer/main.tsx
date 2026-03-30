import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { SessionProvider } from "./context/SessionContext";
import { App } from "./App";
import "./globals.css";

const convex = new ConvexReactClient(
  import.meta.env.VITE_CONVEX_URL ?? "https://next-pika-124.convex.cloud",
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConvexProvider client={convex}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </ConvexProvider>
  </StrictMode>,
);
