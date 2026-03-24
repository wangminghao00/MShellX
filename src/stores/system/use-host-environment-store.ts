"use client";

import { create } from "zustand";
import type { HostEnvironment, HostPlatform } from "@models/runtime/host-environment";

type HostEnvironmentState = {
  environment: HostEnvironment;
  hydrated: boolean;
  setEnvironment: (environment: HostEnvironment) => void;
};

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function inferPlatform(): HostPlatform {
  if (typeof navigator === "undefined") {
    return "unknown";
  }

  const source = [navigator.platform, navigator.userAgent].join(" ").toLowerCase();
  if (source.includes("win")) {
    return "windows";
  }
  if (source.includes("mac")) {
    return "macos";
  }
  if (source.includes("linux")) {
    return "linux";
  }
  return "unknown";
}

export function buildFallbackEnvironment(): HostEnvironment {
  const platform = inferPlatform();
  const tauriRuntime = isTauriRuntime();
  return {
    hostPlatform: platform,
    hostPaths: {
      dataDir: "",
      configDir: "",
      cacheDir: "",
      logDir: "",
      downloadsDir: "",
    },
    hostCapabilities: {
      tray: tauriRuntime && (platform === "windows" || platform === "macos"),
      customTitleBar: !tauriRuntime || platform === "windows",
      nativeDrop: tauriRuntime && platform !== "unknown",
      moshLookup: true,
      rdpCredSsp: platform === "windows",
    },
    hostTools: {
      moshClientAvailable: false,
      moshClientPath: null,
    },
  };
}

export const useHostEnvironmentStore = create<HostEnvironmentState>((set) => ({
  environment: buildFallbackEnvironment(),
  hydrated: false,
  setEnvironment: (environment) =>
    set({
      environment,
      hydrated: true,
    }),
}));
