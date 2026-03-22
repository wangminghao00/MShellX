import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
import { TitleBar } from "@components/layout/title-bar";
import { WindowDebugBeacon } from "@components/layout/window-debug-beacon";
import { WorkspaceLaunchContextBridge } from "@components/layout/workspace-launch-context-bridge";
import { RootLayoutClientEntries } from "@components/layout/root-layout-client-entries";
import { AppRouteShell } from "@views/layout/app-route-shell";

export const metadata: Metadata = {
  title: "MShellX",
  description: "Modern cross-platform desktop client",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const showWindowDebugBeacon = process.env.NODE_ENV === "development";

  return (
    <html lang="zh-CN">
      <body className="antialiased">
        <Providers>
          {showWindowDebugBeacon ? <WindowDebugBeacon /> : null}
          <WorkspaceLaunchContextBridge />
          <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground">
            <div className="relative z-10 flex h-full flex-col">
              <TitleBar />
              <div className="relative flex-1 overflow-hidden">
                <div className="relative z-10 h-full">
                  <AppRouteShell>{children}</AppRouteShell>
                </div>
                <RootLayoutClientEntries />
              </div>
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
