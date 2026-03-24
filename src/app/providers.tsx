"use client";

import { Toaster, toast } from "sonner";
import { useEffect } from "react";
import { ConfigSync } from "@components/layout/config-sync-effect";
import { useHostEnvironmentSync } from "@hooks/app/use-host-environment-sync";
import { useConfigStore } from "@stores/config/use-config-store";
import { DesktopWebGuard } from "@components/layout/desktop-web-guard";
import { AppDialogProvider } from "@components/ui/app-dialog-provider";
import { ErrorBoundarySkeleton } from "@components/ui/error-boundary";

export function Providers({ children }: { children: React.ReactNode }) {
  const hydrateConfig = useConfigStore((state) => state.hydrateConfig);
  const theme = useConfigStore((state) => state.config.theme);
  useHostEnvironmentSync();

  useEffect(() => {
    void hydrateConfig();
  }, [hydrateConfig]);

  useEffect(() => {
    const toastApi = toast as unknown as { success: (...args: unknown[]) => unknown };
    const originalSuccess = toastApi.success;
    toastApi.success = () => undefined;

    return () => {
      toastApi.success = originalSuccess;
    };
  }, []);

  const toasterTheme = theme === "light" || theme === "warm-light" ? "light" : "dark";

  return (
    <AppDialogProvider>
      <ConfigSync />
      <DesktopWebGuard />
      <ErrorBoundarySkeleton>{children}</ErrorBoundarySkeleton>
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
