"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import { useEffect, useState } from "react";
import { ConfigSync } from "@components/layout/config-sync-effect";
import { useConfigStore } from "@stores/config/use-config-store";
import { ConsoleGuard } from "@components/layout/console-guard";
import { DesktopWebGuard } from "@components/layout/desktop-web-guard";
import { AppDialogProvider } from "@components/ui/app-dialog-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  const theme = useConfigStore((state) => state.config.theme);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            retry: 2,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  useEffect(() => {
    const toastApi = toast as unknown as { success: (...args: unknown[]) => unknown };
    const originalSuccess = toastApi.success;
    toastApi.success = () => undefined;

    return () => {
      toastApi.success = originalSuccess;
    };
  }, []);

  // Map theme presets to sonner's supported themes
  const toasterTheme = theme === "light" || theme === "warm-light" ? "light" : "dark";

  return (
    <QueryClientProvider client={queryClient}>
      <AppDialogProvider>
        <ConfigSync />
        <ConsoleGuard />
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
    </QueryClientProvider>
  );
}
