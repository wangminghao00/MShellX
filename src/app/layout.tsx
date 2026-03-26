import type { Metadata } from "next";
import Script from "next/script";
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
          <AppShellChrome>{children}</AppShellChrome>
        </Providers>
      </body>
    </html>
  );
}


