"use client";

import type { Monitor } from "@tauri-apps/api/window";
import type { DesktopSessionDescriptor } from "@services/api/desktop-sessions";

type VncViewerConfig = DesktopSessionDescriptor["viewer"];
type VncParamMap = Record<string, unknown> | null | undefined;

type MonitorBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type WindowRoutingPlan = {
  bounds: MonitorBounds;
  fullscreen: boolean;
  note: string | null;
};

const DEFAULT_VNC_LAUNCH_WIDTH = 1440;
const DEFAULT_VNC_LAUNCH_HEIGHT = 864;

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function readVncBoolean(value: unknown, fallback = false) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  if (typeof value === "string") {
    return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
  }
  return fallback;
}

function readVncString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function parseMonitorTokens(value: unknown) {
  return readVncString(value)
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeMonitorToken(value: string) {
  return value.trim().toLowerCase();
}

function formatMonitorLabel(monitor: Monitor, index: number) {
  const name = readVncString(monitor.name);
  return name ? `${name} (#${index + 1})` : `monitor #${index + 1}`;
}

function buildMonitorAliases(monitor: Monitor, index: number) {
  const aliases = new Set<string>([
    String(index + 1),
    `#${index + 1}`,
    `monitor${index + 1}`,
    `display${index + 1}`,
    `screen${index + 1}`,
  ]);
  const normalizedName = normalizeMonitorToken(monitor.name ?? "");
  if (normalizedName) {
    aliases.add(normalizedName);
  }
  return aliases;
}

function matchMonitor(monitors: Monitor[], token: string) {
  const normalized = normalizeMonitorToken(token);
  if (!normalized) {
    return null;
  }

  const aliasMatch = monitors.find((monitor, index) =>
    buildMonitorAliases(monitor, index).has(normalized),
  );
  if (aliasMatch) {
    return aliasMatch;
  }

  const parsedIndex = Number.parseInt(normalized.replace(/^#/, ""), 10);
  if (Number.isFinite(parsedIndex)) {
    if (parsedIndex >= 1 && parsedIndex <= monitors.length) {
      return monitors[parsedIndex - 1] ?? null;
    }
    if (parsedIndex >= 0 && parsedIndex < monitors.length) {
      return monitors[parsedIndex] ?? null;
    }
  }

  return (
    monitors.find((monitor) =>
      normalizeMonitorToken(monitor.name ?? "").includes(normalized),
    ) ?? null
  );
}

function dedupeMonitors(monitors: Monitor[]) {
  return monitors.filter(
    (monitor, index) => monitors.findIndex((item) => item === monitor) === index,
  );
}

function resolveMonitorBounds(monitor: Monitor, fullscreen: boolean): MonitorBounds {
  if (fullscreen) {
    return {
      x: monitor.position.x,
      y: monitor.position.y,
      width: Math.max(1, monitor.size.width),
      height: Math.max(1, monitor.size.height),
    };
  }

  return {
    x: monitor.workArea.position.x,
    y: monitor.workArea.position.y,
    width: Math.max(1, monitor.workArea.size.width),
    height: Math.max(1, monitor.workArea.size.height),
  };
}

function unionMonitorBounds(monitors: Monitor[], fullscreen: boolean): MonitorBounds | null {
  if (monitors.length === 0) {
    return null;
  }

  const first = resolveMonitorBounds(monitors[0], fullscreen);
  let left = first.x;
  let top = first.y;
  let right = first.x + first.width;
  let bottom = first.y + first.height;

  for (const monitor of monitors.slice(1)) {
    const bounds = resolveMonitorBounds(monitor, fullscreen);
    left = Math.min(left, bounds.x);
    top = Math.min(top, bounds.y);
    right = Math.max(right, bounds.x + bounds.width);
    bottom = Math.max(bottom, bounds.y + bounds.height);
  }

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

function resolveLaunchSize(viewerConfig: NonNullable<VncViewerConfig>) {
  const width =
    typeof viewerConfig.launchWidth === "number" && Number.isFinite(viewerConfig.launchWidth)
      ? Math.max(1, Math.round(viewerConfig.launchWidth))
      : DEFAULT_VNC_LAUNCH_WIDTH;
  const height =
    typeof viewerConfig.launchHeight === "number" && Number.isFinite(viewerConfig.launchHeight)
      ? Math.max(1, Math.round(viewerConfig.launchHeight))
      : DEFAULT_VNC_LAUNCH_HEIGHT;
  return { width, height };
}

function clampWindowToWorkArea(monitor: Monitor, width: number, height: number): MonitorBounds {
  const workArea = resolveMonitorBounds(monitor, false);
  const clampedWidth = Math.max(1, Math.min(workArea.width, width));
  const clampedHeight = Math.max(1, Math.min(workArea.height, height));
  const x = workArea.x + Math.max(0, Math.round((workArea.width - clampedWidth) / 2));
  const y = workArea.y + Math.max(0, Math.round((workArea.height - clampedHeight) / 2));

  return {
    x,
    y,
    width: clampedWidth,
    height: clampedHeight,
  };
}

function resolveRequestedMonitors(params: {
  viewerConfig: NonNullable<VncViewerConfig>;
  vncParams: VncParamMap;
  monitors: Monitor[];
  fallbackMonitor: Monitor | null;
}) {
  const { viewerConfig, vncParams, monitors, fallbackMonitor } = params;
  const launchFullscreen = viewerConfig.launchWindowMode === "maximized";
  const useAllMonitors = readVncBoolean(vncParams?.UseAllMonitors, false);
  const fullScreenMonitorTokens = parseMonitorTokens(vncParams?.FullScreenMonitors);
  const scalingMonitorTokens = parseMonitorTokens(vncParams?.ScalingMonitors);
  const preferredMonitorTokens = parseMonitorTokens(
    readVncString(vncParams?.Monitor) || readVncString(vncParams?.SelectDesktop),
  );

  if (launchFullscreen && useAllMonitors) {
    return {
      launchFullscreen,
      requested: monitors,
      unmatchedTokens: [] as string[],
      reason: "all-monitors" as const,
    };
  }

  const requestedTokens =
    launchFullscreen && fullScreenMonitorTokens.length > 0
      ? fullScreenMonitorTokens
      : launchFullscreen && scalingMonitorTokens.length > 0
        ? scalingMonitorTokens
        : preferredMonitorTokens;

  const requested = requestedTokens
    .map((token) => matchMonitor(monitors, token))
    .filter((monitor): monitor is Monitor => monitor !== null);
  const unmatchedTokens = requestedTokens.filter(
    (token) => matchMonitor(monitors, token) === null,
  );

  if (requested.length > 0) {
    return {
      launchFullscreen,
      requested: launchFullscreen
        ? dedupeMonitors(requested)
        : dedupeMonitors(requested).slice(0, 1),
      unmatchedTokens,
      reason:
        launchFullscreen && fullScreenMonitorTokens.length > 0
          ? ("fullscreen-monitors" as const)
          : launchFullscreen && scalingMonitorTokens.length > 0
            ? ("scaling-monitors" as const)
            : ("preferred-monitor" as const),
    };
  }

  if (!launchFullscreen && fallbackMonitor) {
    return {
      launchFullscreen,
      requested: [fallbackMonitor],
      unmatchedTokens,
      reason: "fallback-window" as const,
    };
  }

  if (launchFullscreen && fallbackMonitor) {
    return {
      launchFullscreen,
      requested: [fallbackMonitor],
      unmatchedTokens,
      reason: "fallback-fullscreen" as const,
    };
  }

  return {
    launchFullscreen,
    requested: [] as Monitor[],
    unmatchedTokens,
    reason: "none" as const,
  };
}

function buildWindowRoutingPlan(params: {
  viewerConfig: NonNullable<VncViewerConfig>;
  vncParams: VncParamMap;
  monitors: Monitor[];
  fallbackMonitor: Monitor | null;
}): WindowRoutingPlan | null {
  const { viewerConfig, monitors, fallbackMonitor } = params;
  const resolved = resolveRequestedMonitors(params);
  const selectedMonitors = resolved.requested;

  if (selectedMonitors.length === 0) {
    return null;
  }

  const multiMonitorSpan = selectedMonitors.length > 1;
  const fullscreen = resolved.launchFullscreen && !multiMonitorSpan;
  const launchSize = resolveLaunchSize(viewerConfig);
  const bounds = fullscreen
    ? resolveMonitorBounds(selectedMonitors[0], true)
    : multiMonitorSpan
      ? unionMonitorBounds(selectedMonitors, true)
      : clampWindowToWorkArea(selectedMonitors[0], launchSize.width, launchSize.height);
  if (!bounds) {
    return null;
  }

  const labels = selectedMonitors.map((monitor) => {
    const index = monitors.findIndex((item) => item === monitor);
    return formatMonitorLabel(monitor, index >= 0 ? index : 0);
  });
  const fallbackLabel =
    fallbackMonitor === null
      ? null
      : formatMonitorLabel(
          fallbackMonitor,
          Math.max(0, monitors.findIndex((item) => item === fallbackMonitor)),
        );

  const unmatchedPrefix =
    resolved.unmatchedTokens.length > 0
      ? `Requested VNC monitor targets ${resolved.unmatchedTokens.join(", ")} were unavailable. `
      : "";

  let note: string | null = null;
  if (resolved.reason === "all-monitors" && multiMonitorSpan) {
    note = `${unmatchedPrefix}VNC viewer spanned across ${selectedMonitors.length} monitors.`;
  } else if (resolved.reason === "fullscreen-monitors" && multiMonitorSpan) {
    note = `${unmatchedPrefix}VNC viewer used FullScreenMonitors across ${selectedMonitors.length} displays.`;
  } else if (resolved.reason === "scaling-monitors" && multiMonitorSpan) {
    note = `${unmatchedPrefix}VNC viewer sized itself to ScalingMonitors across ${selectedMonitors.length} displays.`;
  } else if (resolved.reason === "fallback-fullscreen" && fallbackLabel) {
    note = `${unmatchedPrefix}VNC viewer fell back to ${fallbackLabel} for fullscreen launch.`;
  } else if (resolved.launchFullscreen) {
    note = `${unmatchedPrefix}VNC viewer launched fullscreen on ${labels[0]}.`;
  } else if (resolved.reason === "fallback-window" && fallbackLabel) {
    note = `${unmatchedPrefix}VNC viewer opened at ${bounds.width}x${bounds.height} on ${fallbackLabel}.`;
  } else if (resolved.reason === "preferred-monitor") {
    note = `${unmatchedPrefix}VNC viewer opened at ${bounds.width}x${bounds.height} on ${labels[0]}.`;
  }

  return {
    bounds,
    fullscreen,
    note,
  };
}

export async function applyVncLaunchWindowRouting(params: {
  viewerConfig: VncViewerConfig;
  vncParams: VncParamMap;
}) {
  const { viewerConfig, vncParams } = params;
  if (!viewerConfig || !isTauriRuntime()) {
    return null;
  }

  const windowApi = await import("@tauri-apps/api/window");
  const [monitors, current, primary] = await Promise.all([
    windowApi.availableMonitors().catch(() => [] as Monitor[]),
    windowApi.currentMonitor().catch(() => null),
    windowApi.primaryMonitor().catch(() => null),
  ]);
  const fallbackMonitor = current ?? primary ?? monitors[0] ?? null;
  const plan = buildWindowRoutingPlan({
    viewerConfig,
    vncParams,
    monitors,
    fallbackMonitor,
  });
  if (!plan) {
    return null;
  }

  const appWindow = windowApi.getCurrentWindow();
  await appWindow.setFullscreen(false).catch(() => undefined);
  await appWindow.unmaximize().catch(() => undefined);
  await appWindow
    .setPosition(new windowApi.PhysicalPosition(plan.bounds.x, plan.bounds.y))
    .catch(() => undefined);
  await appWindow
    .setSize(
      new windowApi.PhysicalSize(
        Math.max(1, plan.bounds.width),
        Math.max(1, plan.bounds.height),
      ),
    )
    .catch(() => undefined);
  if (plan.fullscreen) {
    await appWindow.setFullscreen(true).catch(() => undefined);
  }

  return plan.note;
}
