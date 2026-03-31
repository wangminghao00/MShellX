import { tauriInvoke } from "@services/client/tauri-client";

export interface PortForwardStartOptions {
  sessionId: string;
  localHost: string;
  localPort: number;
  remoteHost: string;
  remotePort: number;
}

export interface PortForwardStopOptions {
  sessionId: string;
  forwardId: string;
}

export interface PortForwardReplaceRequest extends PortForwardStartOptions {
  forwardId: string;
  direction: "local" | "remote";
}

export interface PortForwardInfo {
  id: string;
  sessionId: string;
  direction: "local" | "remote";
  localHost: string;
  localPort: number;
  remoteHost: string;
  remotePort: number;
}

export function startLocalPortForward(request: PortForwardStartOptions) {
  return tauriInvoke<PortForwardInfo>("port_forwards_start_local", { request });
}

export function startRemotePortForward(request: PortForwardStartOptions) {
  return tauriInvoke<PortForwardInfo>("port_forwards_start_remote", { request });
}

export function stopPortForward(request: PortForwardStopOptions) {
  return tauriInvoke("port_forwards_stop", { request });
}

export function listPortForwards(sessionId: string) {
  return tauriInvoke<PortForwardInfo[]>("port_forwards_list", { sessionId });
}

export function replacePortForward(request: PortForwardReplaceRequest) {
  return tauriInvoke<PortForwardInfo>("port_forwards_replace", { request });
}

