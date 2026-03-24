import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import { Providers } from "./providers";
import { TitleBar } from "@components/layout/title-bar";
import { WindowDebugBeacon } from "@components/layout/window-debug-beacon";
import { WorkspaceLaunchContextBridge } from "@components/layout/workspace-launch-context-bridge";
import { GlobalQuickPanel } from "@components/layout/global-quick-panel";
import { GlobalAIAssistantEntry } from "@components/ai/global-ai-assistant-entry";
import { AppRouteShell } from "@views/layout/app-route-shell";
import { getConfigBootstrapScript } from "./bootstrap-config-script";

export const metadata: Metadata = {
  title: "MShellX",
  description: "Modern cross-platform desktop client",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="antialiased">
        <Script id="mshellx-bootstrap-config" strategy="beforeInteractive">
          {getConfigBootstrapScript()}
        </Script>
        <Providers>
          <WindowDebugBeacon />
          <WorkspaceLaunchContextBridge />
          <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground">
            <div className="relative z-10 flex h-full flex-col">
              <TitleBar />
              <div className="relative flex-1 overflow-hidden">
                <div className="relative z-10 h-full">
                  <AppRouteShell>{children}</AppRouteShell>
                </div>
                <GlobalQuickPanel />
                <GlobalAIAssistantEntry />
              </div>
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}


