import { tauriInvoke } from "@services/client/tauri-client";

export function getInstallDir() {
  return tauriInvoke<string>("system_get_install_dir");
}

