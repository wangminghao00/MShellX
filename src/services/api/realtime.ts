import { tauriInvoke } from "@services/client/tauri-client";

export type RealtimeTransport = "native-websocket";

export type RealtimeConfig = {
  transport: RealtimeTransport;
  url: string;
  token: string;
  windowId: string;
};

export function getRealtimeConfig() {
  return tauriInvoke<RealtimeConfig>("realtime_get_config");
}

