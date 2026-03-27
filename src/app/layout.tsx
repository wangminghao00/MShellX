import type { Metadata } from "next";
import Script from "next/script";
import { Suspense } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { WindowDebugBeacon } from "@components/layout/window-debug-beacon";
import { getConfigBootstrapScript } from "./bootstrap-config-script";
import { AppShellChrome } from "@views/layout/app-shell-chrome";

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
          <Suspense
            fallback={
              <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground" />
            }
          >
            <AppShellChrome>{children}</AppShellChrome>
          </Suspense>
        </Providers>
      </body>
    </html>
  );
}


