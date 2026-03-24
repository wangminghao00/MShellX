"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useI18n } from "@hooks/app/use-i18n";
import { runAIAssistantTool } from "@hooks/ai/assistant-tool-runner";
import type { AIAssistantToolName, AIAssistantToolRequest } from "@services/ai/assistant-tool-protocol";
import { useAIAssistantStore, type AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import { AIAssistantWindow } from "./ai-assistant-window";

function createMessageId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function summarizeToolResult(result: unknown): string {
  if (!result || typeof result !== "object") {
    return String(result ?? "");
  }
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}

type PendingConfirmState = {
  request: AIAssistantToolRequest;
  preview: string;
  sourceText?: string;
};

function resolveReadDataResource(pathname: string | null) {
  const path = pathname ?? "/";
  if (path.startsWith("/workspace")) return "workspace";
  if (path.startsWith("/connections")) return "connections";
  if (path.startsWith("/tasks")) return "tasks";
  if (path.startsWith("/scripts")) return "scripts";
  return "settings";
}

function buildToolRequest(
  name: AIAssistantToolName,
  pageId: string,
  pathname: string | null,
  sourceText?: string,
): AIAssistantToolRequest | null {
  if (name === "readPageContent") {
    return {
      name,
      payload: { pageId },
    };
  }

  if (name === "readData") {
    return {
      name,
      payload: { resource: resolveReadDataResource(pathname) },
    };
  }

  const text = (sourceText ?? "").trim();
  const normalized = text.toLowerCase();

  if (normalized.includes("disable ai")) {
    return {
      name,
      payload: {
        target: "settings-config",
        patch: { aiAssistantEnabled: false },
      },
    };
  }

  if (normalized.includes("enable ai")) {
    return {
      name,
      payload: {
        target: "settings-config",
        patch: { aiAssistantEnabled: true },
      },
    };
  }

  const modelMatch = text.match(/\bmodel\s+([a-zA-Z0-9._-]+)/i);
  if (modelMatch?.[1]) {
    return {
      name,
      payload: {
        target: "settings-config",
        patch: { aiAssistantModel: modelMatch[1] },
      },
    };
  }

  if (text) {
    return {
      name,
      payload: {
        target: "draft",
        value: text,
      },
    };
  }

  return null;
}

function shouldTriggerApplyChanges(text: string): boolean {
  const normalized = text.toLowerCase();
  return (
    normalized.includes("apply changes") ||
    normalized.includes("disable ai") ||
    normalized.includes("enable ai") ||
    /\bmodel\s+[a-z0-9._-]+/.test(normalized)
  );
}

export function GlobalAIAssistantPanel() {
  const pathname = usePathname();
  const { t, isEnglish } = useI18n();
  const windowState = useAIAssistantStore((state) => state.window);
  const messages = useAIAssistantStore((state) => state.messages);
  const context = useAIAssistantStore((state) => state.context);
  const setContext = useAIAssistantStore((state) => state.setContext);
  const setWindowOpen = useAIAssistantStore((state) => state.setWindowOpen);
  const setWindowMinimized = useAIAssistantStore((state) => state.setWindowMinimized);
  const setWindowSize = useAIAssistantStore((state) => state.setWindowSize);
  const appendMessage = useAIAssistantStore((state) => state.appendMessage);
  const patchMessage = useAIAssistantStore((state) => state.patchMessage);
  const clearMessages = useAIAssistantStore((state) => state.clearMessages);
  const terminals = useWorkspaceStore((state) => state.terminals);
  const activeTerminalId = useWorkspaceStore((state) => state.activeTerminalId);
  const [busy, setBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(null);
  const cancelledRef = useRef(false);

  const pageId = useMemo(() => (pathname || "/").replace(/^\//, "") || "home", [pathname]);
  const activeWorkspaceSessionId = useMemo(() => {
    if (activeTerminalId === null) return null;
    const active = terminals.find((item) => item.id === activeTerminalId);
    return hasWorkspaceProtocolCapability(active?.protocol, "monitor")
      ? getWorkspaceTerminalSessionId(active)
      : null;
  }, [activeTerminalId, terminals]);

  useEffect(() => {
    const title = typeof document !== "undefined" ? document.title : "MShellX";
    setContext({
      pagePath: pathname || "/",
      pageTitle: title,
      workspaceSessionId: activeWorkspaceSessionId,
    });
  }, [activeWorkspaceSessionId, pathname, setContext]);

  const pushSystemMessage = useCallback(
    (content: string, status: AIAssistantMessage["status"] = "done") => {
      appendMessage({
        id: createMessageId(),
        role: "system",
        content,
        createdAt: Date.now(),
        status,
      });
    },
    [appendMessage],
  );

  const runToolRequest = useCallback(
    async (request: AIAssistantToolRequest, sourceText?: string) => {
      if (busy) return;
      cancelledRef.current = false;
      setBusy(true);

      const runningId = createMessageId();
      appendMessage({
        id: runningId,
        role: "assistant",
        content: t("aiAssistant.runningTool", { name: request.name }),
        createdAt: Date.now(),
        status: "running",
      });

      const result = await runAIAssistantTool(request);

      if (cancelledRef.current) {
        patchMessage(runningId, (message) => ({
          ...message,
          content: t("aiAssistant.requestCancelled"),
          status: "error",
        }));
        setBusy(false);
        return;
      }

      if (result.ok) {
        patchMessage(runningId, (message) => ({
          ...message,
          content: summarizeToolResult(result.data),
          status: "done",
        }));
        if (request.name === "applyChanges" && request.confirm) {
          setPendingConfirm(null);
        }
      } else if (result.requiresConfirm) {
        const preview =
          result.preview ??
          result.error ??
          t("aiAssistant.changeNeedsConfirmation");
        setPendingConfirm({
          request: { ...request, confirm: false },
          preview,
          sourceText,
        });
        patchMessage(runningId, (message) => ({
          ...message,
          content: `${t("aiAssistant.confirmationRequired")}\n\n${preview}`,
          status: "error",
        }));
      } else {
        patchMessage(runningId, (message) => ({
          ...message,
          content: result.error ?? t("aiAssistant.toolCallFailed"),
          status: "error",
        }));
      }
      setBusy(false);
    },
    [appendMessage, busy, patchMessage, t],
  );

  const runNamedTool = useCallback(
    (name: AIAssistantToolName, sourceText?: string) => {
      const request = buildToolRequest(name, pageId, pathname, sourceText);
      if (!request) {
        pushSystemMessage(
          isEnglish
            ? "Apply Changes needs a concrete local action, such as: enable ai, disable ai, or model gpt-5."
            : "“应用变更”需要明确的本地动作，例如：enable ai、disable ai，或 model gpt-5。",
        );
        return;
      }
      void runToolRequest(request, sourceText);
    },
    [isEnglish, pageId, pathname, pushSystemMessage, runToolRequest],
  );

  const onSend = useCallback(
    (value: string) => {
      appendMessage({
        id: createMessageId(),
        role: "user",
        content: value,
        createdAt: Date.now(),
        status: "done",
      });

      const normalized = value.toLowerCase();
      if (normalized.includes("read data")) {
        runNamedTool("readData", value);
        return;
      }
      if (shouldTriggerApplyChanges(value)) {
        runNamedTool("applyChanges", value);
        return;
      }
      runNamedTool("readPageContent", value);
    },
    [appendMessage, runNamedTool],
  );

  const onConfirmPending = useCallback(() => {
    if (!pendingConfirm || busy) return;
    setPendingConfirm(null);
    void runToolRequest({ ...pendingConfirm.request, confirm: true }, pendingConfirm.sourceText);
  }, [busy, pendingConfirm, runToolRequest]);

  const onCancelPending = useCallback(() => {
    if (!pendingConfirm) return;
    setPendingConfirm(null);
    pushSystemMessage(t("aiAssistant.pendingChangeCancelled"));
  }, [pendingConfirm, pushSystemMessage, t]);

  const onStop = useCallback(() => {
    cancelledRef.current = true;
    setBusy(false);
    setPendingConfirm(null);
    pushSystemMessage(t("aiAssistant.requestStopped"));
  }, [pushSystemMessage, t]);

  if (!windowState.open || windowState.minimized) {
    return null;
  }

  return (
    <AIAssistantWindow
      windowState={windowState}
      context={context}
      messages={messages}
      busy={busy}
      pendingConfirmPreview={pendingConfirm?.preview ?? null}
      onConfirmPending={onConfirmPending}
      onCancelPending={onCancelPending}
      onClose={() => setWindowOpen(false)}
      onMinimize={() => setWindowMinimized(true)}
      onResize={(delta) => setWindowSize(windowState.width + delta, windowState.height + delta)}
      onSend={onSend}
      onStop={onStop}
      onClear={() => {
        setPendingConfirm(null);
        clearMessages();
      }}
      onQuickTool={(toolName) => runNamedTool(toolName)}
    />
  );
}
