"use client";

import {
  useCallback,
  type DragEvent as ReactDragEvent,
  type MutableRefObject,
} from "react";
import { ensureApiValue } from "@services/client/tauri-client";
import type { TerminalTab } from "@models/workspace/workspace-right-panel-types";
import { isTerminalProtocol } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { transferTerminalTabIntentSchema } from "@models/workspace/workspace-window-intents";
import type { TranslateFn } from "@i18n/messages";

const TRANSFER_POLL_INTERVAL_MS = 1200;
const TRANSFER_TIMEOUT_MS = 20000;
type AbortWorkspaceWindowIntentFn =
  typeof import("@services/api/workspace-windows").abortWorkspaceWindowIntent;

function debugTabTransfer(
  message: string,
  payload?: Record<string, unknown>,
) {
  if (process.env.NODE_ENV !== "development") {
    return;
  }
  const suffix = payload ? ` ${JSON.stringify(payload)}` : "";
  console.info(`[tab-transfer] ${message}${suffix}`);
}

function isDropOutsideWindow(event: ReactDragEvent<HTMLButtonElement>) {
  if (event.dataTransfer.dropEffect === "none") {
    return true;
  }
  const { clientX, clientY } = event;
  return (
    clientX < 0 ||
    clientY < 0 ||
    clientX > window.innerWidth ||
    clientY > window.innerHeight
  );
}

function buildTransferPayload(terminal: TerminalTab, wasActive: boolean) {
  const cleanTab: TerminalTab = {
    ...terminal,
    uiPaused: false,
    transferState: "idle",
    transferIntentId: null,
  };

  return {
    kind: "transferTerminalTab" as const,
    payload: {
      tab: cleanTab,
      wasActive,
    },
    preferredTitle: terminal.nodeName,
  };
}

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function useWorkspaceTabWindowTransfer({
  activeTerminalId,
  t,
  suppressTabClickRef,
}: {
  activeTerminalId: number | null;
  t: TranslateFn;
  suppressTabClickRef: MutableRefObject<number | null>;
}) {
  const setWorkspaceState = useWorkspaceStore(
    (state) => state.setWorkspaceState,
  );
  const patchWorkspaceTerminal = useWorkspaceStore(
    (state) => state.patchWorkspaceTerminal,
  );
  const restoreTransferredTab = useCallback(
    (terminalId: number, reason?: string | null) => {
      debugTabTransfer("restore", {
        terminalId,
        reason: reason ?? null,
      });
      patchWorkspaceTerminal(terminalId, (terminal) => ({
        ...terminal,
        uiPaused: false,
        transferState: reason ? "failedRecovering" : "idle",
        transferIntentId: null,
        errorMessage: reason?.trim()
          ? reason
          : terminal.errorMessage ?? null,
      }));
    },
    [patchWorkspaceTerminal],
  );

  const commitTransferredTab = useCallback(
    (terminalId: number, wasActive: boolean) => {
      debugTabTransfer("commit", {
        terminalId,
        wasActive,
      });
      setWorkspaceState((state) => {
        const remaining = state.terminals.filter(
          (terminal) => terminal.id !== terminalId,
        );
        const currentActiveId = state.activeTerminalId;
        const nextActiveId =
          wasActive || currentActiveId === terminalId
            ? (remaining[0]?.id ?? null)
            : currentActiveId;
        return {
          terminals: remaining,
          activeTerminalId: nextActiveId,
        };
      });
    },
    [setWorkspaceState],
  );

  const handleTabDragStart = useCallback(
    (event: ReactDragEvent<HTMLButtonElement>, terminal: TerminalTab) => {
      if (
        terminal.kind !== "terminal" ||
        terminal.transferState === "transferring" ||
        terminal.status === "closing"
      ) {
        event.preventDefault();
        return;
      }
      debugTabTransfer("dragstart", {
        terminalId: terminal.id,
        nodeName: terminal.nodeName,
        kind: terminal.kind,
      });
      event.dataTransfer.setData("text/plain", terminal.nodeId);
      event.dataTransfer.effectAllowed = "move";
    },
    [],
  );

  const handleTabDragEnd = useCallback(
    (event: ReactDragEvent<HTMLButtonElement>, terminal: TerminalTab) => {
      if (
        terminal.kind !== "terminal" ||
        terminal.transferState === "transferring" ||
        terminal.status === "closing"
      ) {
        return;
      }
      if (!isDropOutsideWindow(event)) {
        return;
      }

      debugTabTransfer("dragend-outside-window", {
        terminalId: terminal.id,
        clientX: event.clientX,
        clientY: event.clientY,
        dropEffect: event.dataTransfer.dropEffect,
      });

      suppressTabClickRef.current = terminal.id;
      window.setTimeout(() => {
        if (suppressTabClickRef.current === terminal.id) {
          suppressTabClickRef.current = null;
        }
      }, 0);

      const terminalSessionId = getWorkspaceTerminalSessionId(terminal);
      const canTransferExistingSession =
        terminal.protocol &&
        isTerminalProtocol(terminal.protocol) &&
        Boolean(terminalSessionId);

      void (async () => {
        if (!canTransferExistingSession) {
          try {
            const { spawnWorkspaceProcessForConnection } = await import(
              "@services/runtime/open-workspace-window"
            );
            debugTabTransfer("spawn-connection-process", {
              terminalId: terminal.id,
              nodeId: terminal.nodeId,
            });
            await spawnWorkspaceProcessForConnection({
              connectionId: terminal.nodeId,
              nodeName: terminal.nodeName,
              nodeIp: terminal.nodeIp || null,
              launchFailureMessage: t("connectionPage.detachedWorkspaceOpenFail"),
            });
          } catch (error) {
            debugTabTransfer("spawn-connection-process-error", {
              terminalId: terminal.id,
              message: error instanceof Error ? error.message : String(error),
            });
          }
          return;
        }

        const wasActive = activeTerminalId === terminal.id;
        let transferId: string | null = null;
        let abortWorkspaceWindowIntent: AbortWorkspaceWindowIntentFn | null = null;
        try {
          const [
            {
              abortWorkspaceWindowIntent: abortWorkspaceWindowIntentImpl,
              createWorkspaceWindowIntent,
              getWorkspaceWindowIntent,
            },
            { spawnWorkspaceProcessForTransfer },
          ] = await Promise.all([
            import("@services/api/workspace-windows"),
            import("@services/runtime/open-workspace-window"),
          ]);
          abortWorkspaceWindowIntent = abortWorkspaceWindowIntentImpl;

          debugTabTransfer("create-transfer-start", {
            terminalId: terminal.id,
            nodeId: terminal.nodeId,
            terminalSessionId,
            wasActive,
          });
          const transferRequest = buildTransferPayload(terminal, wasActive);
          transferTerminalTabIntentSchema.parse(transferRequest.payload);
          const createResult = ensureApiValue(
            await createWorkspaceWindowIntent(transferRequest),
          );
          transferId = createResult.intentId;
          debugTabTransfer("create-transfer-success", {
            terminalId: terminal.id,
            transferId,
          });

          patchWorkspaceTerminal(terminal.id, (item) => ({
            ...item,
            uiPaused: true,
            transferState: "transferring",
            transferIntentId: transferId,
          }));

          await spawnWorkspaceProcessForTransfer({
            transferId,
            launchFailureMessage: t("workspaceTransfer.launchFailed"),
          });
          debugTabTransfer("spawn-transfer-process-success", {
            terminalId: terminal.id,
            transferId,
          });

          const deadline = Date.now() + TRANSFER_TIMEOUT_MS;
          while (Date.now() < deadline) {
            const record = ensureApiValue(
              await getWorkspaceWindowIntent({ intentId: transferId }),
            );
            debugTabTransfer("transfer-record", {
              terminalId: terminal.id,
              transferId,
              status: record.status,
              reason: record.reason ?? null,
            });
            if (record.status === "committed") {
              commitTransferredTab(terminal.id, wasActive);
              return;
            }
            if (record.status === "aborted") {
              restoreTransferredTab(terminal.id, record.reason ?? null);
              return;
            }
            await wait(TRANSFER_POLL_INTERVAL_MS);
          }
          if (!abortWorkspaceWindowIntent) {
            throw new Error(t("workspaceTransfer.launchFailed"));
          }

          const abortedIntent = ensureApiValue(
            await abortWorkspaceWindowIntent({
              intentId: transferId,
              reason: t("workspaceTransfer.confirmationTimeout"),
            }),
          );
          restoreTransferredTab(
            terminal.id,
            abortedIntent.reason ??
              t("workspaceTransfer.transferTimedOut"),
          );
        } catch (error) {
          debugTabTransfer("transfer-error", {
            terminalId: terminal.id,
            transferId,
            message: error instanceof Error ? error.message : String(error),
          });
          if (transferId && abortWorkspaceWindowIntent) {
            try {
              const abortedIntent = ensureApiValue(
                await abortWorkspaceWindowIntent({
                  intentId: transferId,
                  reason: error instanceof Error ? error.message : String(error),
                }),
              );
              if (abortedIntent.status === "committed") {
                commitTransferredTab(terminal.id, wasActive);
                return;
              }
            } catch {
              // Ignore follow-up abort failures.
            }
          }
          restoreTransferredTab(
            terminal.id,
            error instanceof Error ? error.message : String(error),
          );
        }
      })();
    },
    [
      activeTerminalId,
      commitTransferredTab,
      restoreTransferredTab,
      patchWorkspaceTerminal,
      suppressTabClickRef,
      t,
    ],
  );

  return {
    handleTabDragStart,
    handleTabDragEnd,
  };
}
