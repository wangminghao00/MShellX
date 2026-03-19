"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { APP_VERSION } from "@models/runtime/app-meta";
import { isVersionNewer, type AppUpdateManifest } from "@models/runtime/app-update";

type UpdateState = "idle" | "checking" | "available" | "latest" | "error";

const UPDATE_ENDPOINT = process.env.NEXT_PUBLIC_APP_UPDATE_MANIFEST?.trim() || "";

export function useAppUpdate(isEnglish: boolean, enabled = true) {
  const [state, setState] = useState<UpdateState>(UPDATE_ENDPOINT ? "idle" : "error");
  const [manifest, setManifest] = useState<AppUpdateManifest | null>(null);
  const [error, setError] = useState<string | null>(UPDATE_ENDPOINT ? null : isEnglish ? "Update endpoint is not configured." : "未配置更新地址。");
  const [checkedAt, setCheckedAt] = useState<number | null>(null);

  const checkForUpdates = useCallback(async () => {
    if (!UPDATE_ENDPOINT) {
      setState("error");
      setError(isEnglish ? "Update endpoint is not configured." : "未配置更新地址。");
      return null;
    }

    setState("checking");
    setError(null);

    try {
      const response = await fetch(UPDATE_ENDPOINT, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }

      const payload = (await response.json()) as AppUpdateManifest;
      setManifest(payload);
      setCheckedAt(Date.now());
      setState(isVersionNewer(APP_VERSION, payload.version) ? "available" : "latest");
      return payload;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(message);
      setState("error");
      return null;
    }
  }, [isEnglish]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    void checkForUpdates();
  }, [checkForUpdates, enabled]);

  return useMemo(
    () => ({
      currentVersion: APP_VERSION,
      updateEndpoint: UPDATE_ENDPOINT,
      state,
      manifest,
      error,
      checkedAt,
      isChecking: state === "checking",
      hasUpdate: state === "available",
      checkForUpdates,
    }),
    [checkedAt, checkForUpdates, error, manifest, state]
  );
}
