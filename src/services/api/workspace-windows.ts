import { tauriInvoke } from "@services/client/tauri-client";
import type {
  WorkspaceWindowIntentAbortRequest,
  WorkspaceWindowIntentCreateRequest,
  WorkspaceWindowIntentCreateResult,
  WorkspaceWindowIntentLookupRequest,
  WorkspaceWindowIntentRecord,
  WorkspaceWindowLaunchContext,
  WorkspaceWindowSpawnProcessRequest,
  WorkspaceWindowSpawnProcessResult,
} from "@models/workspace/workspace-window-intents";

export function createWorkspaceWindowIntent(
  request: WorkspaceWindowIntentCreateRequest,
) {
  return tauriInvoke<WorkspaceWindowIntentCreateResult>(
    "workspace_windows_create_intent",
    { request },
  );
}

export function claimWorkspaceWindowIntent(
  request: WorkspaceWindowIntentLookupRequest,
) {
  return tauriInvoke<WorkspaceWindowIntentRecord>(
    "workspace_windows_claim_intent",
    { request },
  );
}

export function commitWorkspaceWindowIntent(
  request: WorkspaceWindowIntentLookupRequest,
) {
  return tauriInvoke<WorkspaceWindowIntentRecord>(
    "workspace_windows_commit_intent",
    { request },
  );
}

export function abortWorkspaceWindowIntent(
  request: WorkspaceWindowIntentAbortRequest,
) {
  return tauriInvoke<WorkspaceWindowIntentRecord>(
    "workspace_windows_abort_intent",
    { request },
  );
}

export function getWorkspaceWindowIntent(
  request: WorkspaceWindowIntentLookupRequest,
) {
  return tauriInvoke<WorkspaceWindowIntentRecord>(
    "workspace_windows_get_intent",
    { request },
  );
}

export function spawnWorkspaceWindowProcess(
  request: WorkspaceWindowSpawnProcessRequest,
) {
  return tauriInvoke<WorkspaceWindowSpawnProcessResult>(
    "workspace_windows_spawn_process",
    { request },
  );
}

export function getWorkspaceWindowLaunchContext() {
  return tauriInvoke<WorkspaceWindowLaunchContext | null>(
    "workspace_windows_get_launch_context",
  );
}
