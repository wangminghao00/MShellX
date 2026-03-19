"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Bot } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import { runAIAssistantTool } from "@hooks/ai/assistant-tool-runner";
import type { AIAssistantToolName, AIAssistantToolRequest } from "@services/ai/assistant-tool-protocol";
import { useAIAssistantStore, type AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";
import { useConfigStore } from "@stores/config/use-config-store";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { cn } from "@utils/cn";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import { useAIAssistantDrag } from "./ai-assistant-drag";
import { AIAssistantWindow } from "./ai-assistant-window";
const SSR_FALLBACK_POSITION = { x: 24, y: 96 };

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
  sourceText?: string
): AIAssistantToolRequest {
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

  return {
    name,
    payload: {
      target: "draft",
      value: text || "AI draft update request.",
    },
  };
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

export function GlobalAIAssistantEntry() {
  const pathname = usePathname();
  const { isEnglish } = useI18n();
  const enabled = useConfigStore((state) => state.config.aiAssistantEnabled);
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const position = useAIAssistantStore((state) => state.position);
  const windowState = useAIAssistantStore((state) => state.window);
  const messages = useAIAssistantStore((state) => state.messages);
  const context = useAIAssistantStore((state) => state.context);
  const setContext = useAIAssistantStore((state) => state.setContext);
  const setPosition = useAIAssistantStore((state) => state.setPosition);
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
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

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
  const { onPointerDown, consumeSuppressClick } = useAIAssistantDrag({
    position,
    onPositionChange: setPosition,
  });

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
    [appendMessage]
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
        content: isEnglish ? `Running ${request.name}...` : `Running ${request.name}...`,
        createdAt: Date.now(),
        status: "running",
      });

      const result = await runAIAssistantTool(request);

      if (cancelledRef.current) {
        patchMessage(runningId, (message) => ({
          ...message,
          content: isEnglish ? "Request cancelled." : "Request cancelled.",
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
          (isEnglish ? "This change needs your confirmation." : "This change needs your confirmation.");
        setPendingConfirm({
          request: { ...request, confirm: false },
          preview,
          sourceText,
        });
        patchMessage(runningId, (message) => ({
          ...message,
          content:
            (isEnglish ? "Confirmation required. Review and confirm in the panel below." : "Confirmation required. Review and confirm in the panel below.") +
            `\n\n${preview}`,
          status: "error",
        }));
      } else {
        patchMessage(runningId, (message) => ({
          ...message,
          content: result.error ?? (isEnglish ? "Tool call failed." : "Tool call failed."),
          status: "error",
        }));
      }
      setBusy(false);
    },
    [appendMessage, busy, isEnglish, patchMessage]
  );

  const runNamedTool = useCallback(
    (name: AIAssistantToolName, sourceText?: string) => {
      const request = buildToolRequest(name, pageId, pathname, sourceText);
      void runToolRequest(request, sourceText);
    },
    [pageId, pathname, runToolRequest]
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
    [appendMessage, runNamedTool]
  );

  const onConfirmPending = useCallback(() => {
    if (!pendingConfirm || busy) return;
    setPendingConfirm(null);
    void runToolRequest({ ...pendingConfirm.request, confirm: true }, pendingConfirm.sourceText);
  }, [busy, pendingConfirm, runToolRequest]);

  const onCancelPending = useCallback(() => {
    if (!pendingConfirm) return;
    setPendingConfirm(null);
    pushSystemMessage(
      isEnglish ? "Pending change request was canceled." : "Pending change request was canceled."
    );
  }, [isEnglish, pendingConfirm, pushSystemMessage]);

  const onStop = useCallback(() => {
    cancelledRef.current = true;
    setBusy(false);
    setPendingConfirm(null);
    pushSystemMessage(isEnglish ? "Assistant request stopped." : "Assistant request stopped.");
  }, [isEnglish, pushSystemMessage]);

  if (!enabled) return null;

  return (
    <>
      <button
        type="button"
        onPointerDown={onPointerDown}
        onClick={() => {
          if (consumeSuppressClick()) return;
          setWindowOpen(true);
          setWindowMinimized(false);
        }}
        className={cn(
          "app-surface-floating pointer-events-auto fixed z-[69] inline-flex h-[52px] w-[52px] items-center justify-center rounded-full text-[var(--theme-accent-primary)] transition-transform duration-150",
          lowPerfMode ? "shadow-none hover:scale-100" : "hover:scale-[1.03]"
        )}
        style={{
          left: `${(hydrated ? position.x : SSR_FALLBACK_POSITION.x)}px`,
          top: `${(hydrated ? position.y : SSR_FALLBACK_POSITION.y)}px`,
        }}
        title={isEnglish ? "Open AI Assistant" : "Open AI Assistant"}
      >
        <Bot className="h-5 w-5" />
      </button>

      {hydrated && windowState.open && !windowState.minimized ? (
        <AIAssistantWindow
          isEnglish={isEnglish}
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
      ) : null}
    </>
  );
}
