import { tauriInvoke } from "@services/client/tauri-client";
import type { HostEnvironment } from "@models/runtime/host-environment";

export function getInstallDir() {
  return tauriInvoke<string>("system_get_install_dir");
}

export function getHostEnvironment() {
  return tauriInvoke<HostEnvironment>("system_get_host_environment");
}

export function exitApplication() {
  return tauriInvoke<void>("system_exit_application");
}

export function cancelApplicationExit() {
  return tauriInvoke<void>("system_cancel_application_exit");
}

export function openExternalUrl(url: string) {
  return tauriInvoke<void>("system_open_external_url", { url });
}

