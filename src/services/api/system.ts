import { tauriInvoke } from "@services/client/tauri-client";
import type { HostEnvironment } from "@models/runtime/host-environment";

export function getInstallDir() {
  return tauriInvoke<string>("system_get_install_dir");
}

export function getHostEnvironment() {
  return tauriInvoke<HostEnvironment>("system_get_host_environment");
}

