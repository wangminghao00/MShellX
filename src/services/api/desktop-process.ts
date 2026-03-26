import { tauriInvoke } from "@services/client/tauri-client";

export type DesktopProtocol = "rdp" | "vnc" | "webrtc";

export type DesktopProcessLaunchContext = {
  connectionId: string;
  protocol: DesktopProtocol;
  preferredTitle?: string | null;
};

export function spawnDesktopProcess(request: {
  launchContext: DesktopProcessLaunchContext;
}) {
  return tauriInvoke<{ pid?: number | null }>("desktop_process_spawn", { request });
}

export function getDesktopProcessLaunchContext() {
  return tauriInvoke<DesktopProcessLaunchContext | null>("desktop_process_get_launch_context");
}
