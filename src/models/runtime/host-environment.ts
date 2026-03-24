export type HostPlatform = "windows" | "macos" | "linux" | "unknown";

export type HostPaths = {
  dataDir: string;
  configDir: string;
  cacheDir: string;
  logDir: string;
  downloadsDir: string;
};

export type HostCapabilities = {
  tray: boolean;
  customTitleBar: boolean;
  nativeDrop: boolean;
  moshLookup: boolean;
  rdpCredSsp: boolean;
};

export type HostTools = {
  moshClientAvailable: boolean;
  moshClientPath?: string | null;
};

export type HostEnvironment = {
  hostPlatform: HostPlatform;
  hostPaths: HostPaths;
  hostCapabilities: HostCapabilities;
  hostTools: HostTools;
};
