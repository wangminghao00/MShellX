"use client";

import { Toaster } from "sonner";
import { ConfigSync } from "@components/layout/config-sync-effect";
import { useConfigStore } from "@stores/config/use-config-store";
import { DesktopWebGuard } from "@components/layout/desktop-web-guard";
import { AppDialogProvider } from "@components/ui/app-dialog-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  const theme = useConfigStore((state) => state.config.theme);

  const toasterTheme = theme === "light" || theme === "warm-light" ? "light" : "dark";

  return (
    <AppDialogProvider>
      <ConfigSync />
      <DesktopWebGuard />
      {children}
      <Toaster
        position="top-center"
        theme={toasterTheme}
        richColors
        closeButton
        toastOptions={{
          duration: 4000,
        }}
      />
    </AppDialogProvider>
  );
}

