import type { HostPlatform } from "@models/runtime/host-environment";

const LEGACY_DOWNLOAD_PATH_VALUES = new Set([
  "download",
  "downloads",
  "下载",
  "下載",
]);

function isWindowsAbsolutePath(path: string) {
  return (
    /^[A-Za-z]:[\\/]/.test(path) ||
    /^\\\\[^\\]+\\[^\\]+/.test(path) ||
    /^\\\\\?\\/.test(path)
  );
}

export function isLegacyDownloadPathValue(path: string) {
  return LEGACY_DOWNLOAD_PATH_VALUES.has(path.trim().toLowerCase());
}

export function isAbsoluteHostPath(path: string, hostPlatform: HostPlatform) {
  const trimmed = path.trim();
  if (!trimmed) {
    return false;
  }

  if (hostPlatform === "windows") {
    return isWindowsAbsolutePath(trimmed);
  }

  if (hostPlatform === "macos" || hostPlatform === "linux") {
    return trimmed.startsWith("/");
  }

  return isWindowsAbsolutePath(trimmed) || trimmed.startsWith("/");
}

export function isUsableDownloadBasePath(
  path: string,
  hostPlatform: HostPlatform,
) {
  const trimmed = path.trim();
  return (
    trimmed.length > 0 &&
    !isLegacyDownloadPathValue(trimmed) &&
    isAbsoluteHostPath(trimmed, hostPlatform)
  );
}
