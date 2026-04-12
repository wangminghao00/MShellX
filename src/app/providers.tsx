"use client";

import { useEffect } from "react";
import { ConfigSync } from "@components/layout/config-sync-effect";
import { useHostEnvironmentSync } from "@hooks/app/use-host-environment-sync";
import { useConfigStore } from "@stores/config/use-config-store";
import { DesktopWebGuard } from "@components/layout/desktop-web-guard";
import { AppDialogProvider } from "@components/ui/app-dialog-provider";
import { ErrorBoundarySkeleton } from "@components/ui/error-boundary";

export function Providers({ children }: { children: React.ReactNode }) {
  const hydrateConfig = useConfigStore((state) => state.hydrateConfig);
  useHostEnvironmentSync();

  useEffect(() => {
    void hydrateConfig();
  }, [hydrateConfig]);

  return (
    <AppDialogProvider>
      <ConfigSync />
      <DesktopWebGuard />
      <ErrorBoundarySkeleton>{children}</ErrorBoundarySkeleton>
    </AppDialogProvider>
  );
}
