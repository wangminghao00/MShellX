"use client";

import { useEffect, useState } from "react";
import type { AppConfig } from "@models/config";

export const TERMINAL_BACKGROUND_IMAGE_UPDATED_EVENT =
  "mshellx:terminal-background-image-updated";

type UseTerminalBackgroundImageUrlArgs = {
  mode: AppConfig["terminalBackgroundMode"];
  imagePath: string | null;
};

export function useTerminalBackgroundImageUrl({
  mode,
  imagePath,
}: UseTerminalBackgroundImageUrlArgs) {
  const [url, setUrl] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const handleBackgroundRefresh = () => {
      setRefreshToken((value) => value + 1);
    };

    window.addEventListener(
      TERMINAL_BACKGROUND_IMAGE_UPDATED_EVENT,
      handleBackgroundRefresh,
    );

    return () => {
      window.removeEventListener(
        TERMINAL_BACKGROUND_IMAGE_UPDATED_EVENT,
        handleBackgroundRefresh,
      );
    };
  }, []);

  useEffect(() => {
    if (
      mode !== "custom-image" ||
      !imagePath ||
      typeof window === "undefined" ||
      !("__TAURI_INTERNALS__" in window)
    ) {
      setUrl(null);
      return;
    }

    let cancelled = false;
    void import("@tauri-apps/api/core")
      .then(({ convertFileSrc }) => {
        if (!cancelled) {
          const sourceUrl = convertFileSrc(imagePath);
          const separator = sourceUrl.includes("?") ? "&" : "?";
          setUrl(`${sourceUrl}${separator}v=${Date.now()}-${refreshToken}`);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUrl(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [imagePath, mode, refreshToken]);

  return url;
}
