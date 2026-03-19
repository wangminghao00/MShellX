"use client";

import { useMemo } from "react";
import { Bot, Check, Minus, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@components/ui/button";
import { AIAssistantChatPanel } from "./ai-assistant-chat-panel";
import type {
  AIAssistantMessage,
  AIAssistantSessionContext,
  AIAssistantWindowState,
} from "@stores/assistant/use-ai-assistant-store";

type AIAssistantWindowProps = {
  isEnglish: boolean;
  windowState: AIAssistantWindowState;
  context: AIAssistantSessionContext;
  messages: AIAssistantMessage[];
  busy: boolean;
  pendingConfirmPreview: string | null;
  onConfirmPending: () => void;
  onCancelPending: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onResize: (delta: number) => void;
  onSend: (value: string) => void;
  onStop: () => void;
  onClear: () => void;
  onQuickTool: (toolName: "readPageContent" | "readData" | "applyChanges") => void;
};

export function AIAssistantWindow({
  isEnglish,
  windowState,
  context,
  messages,
  busy,
  pendingConfirmPreview,
  onConfirmPending,
  onCancelPending,
  onClose,
  onMinimize,
  onResize,
  onSend,
  onStop,
  onClear,
  onQuickTool,
}: AIAssistantWindowProps) {
  const labels = useMemo(
    () => ({
      title: isEnglish ? "AI Assistant" : "AI Assistant",
      currentPage: isEnglish ? "Page" : "Page",
      readPage: isEnglish ? "Read Page" : "Read Page",
      readData: isEnglish ? "Read Data" : "Read Data",
      applyChanges: isEnglish ? "Apply Changes" : "Apply Changes",
      confirmTitle: isEnglish ? "Write confirmation required" : "Write confirmation required",
      confirmHint: isEnglish
        ? "Review this preview before applying changes."
        : "Review this preview before applying changes.",
      confirm: isEnglish ? "Confirm" : "Confirm",
      cancel: isEnglish ? "Cancel" : "Cancel",
      increase: isEnglish ? "Larger" : "Larger",
      decrease: isEnglish ? "Smaller" : "Smaller",
      minimize: isEnglish ? "Minimize" : "Minimize",
      close: isEnglish ? "Close" : "Close",
    }),
    [isEnglish]
  );

  return (
    <section
      className="app-surface-floating pointer-events-auto fixed z-[70] overflow-hidden rounded-2xl"
      style={{
        width: `${windowState.width}px`,
        height: `${windowState.height}px`,
        right: "24px",
        bottom: "88px",
      }}
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-3 py-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[var(--theme-accent-primary)]">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-[var(--theme-text-primary)]">
              {labels.title}
            </div>
            <div className="truncate text-[10px] text-[var(--theme-text-secondary)]">
              {labels.currentPage}: {context.pagePath}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title={labels.decrease}
              className="h-7 w-7"
              onClick={() => onResize(-40)}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title={labels.increase}
              className="h-7 w-7"
              onClick={() => onResize(40)}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title={labels.minimize}
              className="h-7 w-7"
              onClick={onMinimize}
            >
              <Sparkles className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title={labels.close}
              className="h-7 w-7"
              onClick={onClose}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        <div className="flex items-center gap-1.5 border-b border-[color:var(--theme-border-primary)] px-2.5 py-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            onClick={() => onQuickTool("readPageContent")}
          >
            {labels.readPage}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            onClick={() => onQuickTool("readData")}
          >
            {labels.readData}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            onClick={() => onQuickTool("applyChanges")}
          >
            {labels.applyChanges}
          </Button>
        </div>

        {pendingConfirmPreview ? (
          <div className="mx-2.5 mt-2 rounded-xl border border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_14%,var(--theme-bg-secondary)_86%)] p-2.5">
            <div className="text-[11px] font-semibold text-[var(--theme-text-primary)]">
              {labels.confirmTitle}
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--theme-text-secondary)]">
              {labels.confirmHint}
            </div>
            <pre className="mt-2 max-h-[120px] overflow-auto whitespace-pre-wrap rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2 text-[10px] text-[var(--theme-text-primary)]">
              {pendingConfirmPreview}
            </pre>
            <div className="mt-2 flex items-center justify-end gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={onCancelPending}
              >
                {labels.cancel}
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={onConfirmPending}
                disabled={busy}
              >
                <Check className="h-3.5 w-3.5" />
                {labels.confirm}
              </Button>
            </div>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 p-2.5">
          <AIAssistantChatPanel
            isEnglish={isEnglish}
            messages={messages}
            busy={busy}
            onSend={onSend}
            onStop={onStop}
            onClear={onClear}
          />
        </div>
      </div>
    </section>
  );
}
