import { tauriInvoke } from "@services/client/tauri-client";

export type ApproveSshKnownHostRequest = {
  host: string;
  port: number;
  keyType: string;
  fingerprintSha256: string;
};

export function approveSshKnownHost(request: ApproveSshKnownHostRequest) {
  return tauriInvoke("ssh_known_hosts_approve", { request });
}
