"use client";

import { useEffect } from "react";
import { getHostEnvironment } from "@services/api/system";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  buildFallbackEnvironment,
  useHostEnvironmentStore,
} from "@stores/system/use-host-environment-store";

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

let hydrationPromise: Promise<void> | null = null;

export function useHostEnvironmentSync() {
  const setEnvironment = useHostEnvironmentStore((state) => state.setEnvironment);

  useEffect(() => {
    if (hydrationPromise) {
      void hydrationPromise;
      return;
    }

    hydrationPromise = (async () => {
      if (!isTauriRuntime()) {
        setEnvironment(buildFallbackEnvironment());
        return;
      }

      try {
        const environment = ensureApiValue(await getHostEnvironment());
        setEnvironment(environment);
      } catch (error) {
        console.error("Load host environment failed:", error);
        setEnvironment(buildFallbackEnvironment());
      }
    })().finally(() => {
      hydrationPromise = null;
    });
  }, [setEnvironment]);
}
