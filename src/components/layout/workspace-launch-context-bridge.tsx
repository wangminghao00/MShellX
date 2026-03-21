"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ensureApiSuccess } from "@services/client/tauri-client";
import { getWorkspaceWindowLaunchContext } from "@services/api/workspace-windows";
import { useWorkspaceLaunchStore } from "@stores/workspace/use-workspace-launch-store";

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function WorkspaceLaunchContextBridge() {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const ready = useWorkspaceLaunchStore((state) => state.ready);
  const consumed = useWorkspaceLaunchStore((state) => state.consumed);
  const context = useWorkspaceLaunchStore((state) => state.context);
  const setLaunchContext = useWorkspaceLaunchStore((state) => state.setLaunchContext);
  const markReady = useWorkspaceLaunchStore((state) => state.markReady);
  const clearLaunchContext = useWorkspaceLaunchStore((state) => state.clearLaunchContext);

  useEffect(() => {
    if (ready) {
      return;
    }

    let cancelled = false;
    if (!isTauriRuntime()) {
      markReady();
      return;
    }

    void getWorkspaceWindowLaunchContext()
      .then((response) => {
        if (cancelled) {
          return;
        }
        const launchContext = ensureApiSuccess(response) ?? null;
        setLaunchContext(launchContext);
        markReady();
      })
      .catch(() => {
        if (!cancelled) {
          clearLaunchContext();
          markReady();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clearLaunchContext, markReady, ready, setLaunchContext]);

  useEffect(() => {
    if (!ready || !context || consumed) {
      return;
    }
    if (pathname !== "/workspace") {
      router.replace("/workspace");
    }
  }, [consumed, context, pathname, ready, router]);

  return null;
}
