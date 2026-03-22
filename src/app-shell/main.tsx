"use client";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "../app/globals.css";
import { Providers } from "@app/providers";
import { WorkspaceLaunchContextBridge } from "@components/layout/workspace-launch-context-bridge";
import { RootLayoutClientEntries } from "@components/layout/root-layout-client-entries";
import { appShellRouter } from "./router";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("App shell root container not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <Providers>
      <WorkspaceLaunchContextBridge />
      <RouterProvider router={appShellRouter} />
      <RootLayoutClientEntries />
    </Providers>
  </StrictMode>,
);
