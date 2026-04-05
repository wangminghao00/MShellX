"use client";

import { useEffect, useMemo, useState } from "react";
import type { ChatTaskHint, RunEvent } from "@services/api/ai";
import {
  Bot,
  Check,
  Minus,
  Minimize2,
  Plus,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { AIAssistantChatPanel } from "./ai-assistant-chat-panel";
import { useI18n } from "@hooks/app/use-i18n";
import { clampAIAssistantPosition, useAIAssistantDrag } from "./ai-assistant-drag";
import type {
  AIAssistantMessage,
  AIAssistantPosition,
  AIAssistantWindowState,
} from "@stores/assistant/use-ai-assistant-store";

type AIAssistantWindowProps = {
  windowState: AIAssistantWindowState;
  windowPosition: AIAssistantPosition;
  pageTitle: string;
  messages: AIAssistantMessage[];
  activeEvents: RunEvent[];
  activeRunId: string | null;
  activeRunStatus: string | null;
  busy: boolean;
  providerDisabledReason: string | null;
  modelValue: string;
  modelOptions: string[];
  reasoningValue: string;
  modelPlaceholder: string;
  pendingConfirmPreview: string | null;
  onConfirmPending: () => void;
  onCancelPending: () => void;
  onMinimize: () => void;
  onResize: (delta: number) => void;
  onWindowPositionChange: (position: AIAssistantPosition) => void;
  onSend: (
    value: string,
    options?: {
      taskHint?: ChatTaskHint;
      model?: string;
      reasoningEffort?: string;
    },
  ) => void;
  onStop: () => void;
  onClear: () => void;
  onModelChange: (value: string) => void;
  onReasoningChange: (value: string) => void;
};

function ContextChip({ value }: { value: string }) {
  return (
    <span
      className="inline-flex max-w-full items-center rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_74%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_52%,transparent)] px-2 py-0.5 text-[9px] leading-4 text-[var(--theme-text-secondary)]"
    >
      <span className="truncate">{value}</span>
    </span>
  );
}

export function AIAssistantWindow({
  windowState,
  windowPosition,
  pageTitle,
  messages,
  activeEvents,
  activeRunId,
  activeRunStatus,
  busy,
  providerDisabledReason,
  modelValue,
  modelOptions,
  reasoningValue,
  modelPlaceholder,
  pendingConfirmPreview,
  onConfirmPending,
  onCancelPending,
  onMinimize,
  onResize,
  onWindowPositionChange,
  onSend,
  onStop,
  onClear,
  onModelChange,
  onReasoningChange,
}: AIAssistantWindowProps) {
  const { t } = useI18n();
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : windowState.width + 48,
    height: typeof window !== "undefined" ? window.innerHeight : windowState.height + 120,
  }));

  useEffect(() => {
    const syncViewport = () => {
      setViewportSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    syncViewport();
    window.addEventListener("resize", syncViewport);
    return () => {
      window.removeEventListener("resize", syncViewport);
    };
  }, []);

  const frameSize = useMemo(
    () => ({
      width: Math.min(windowState.width, Math.max(320, viewportSize.width - 16)),
      height: Math.min(windowState.height, Math.max(420, viewportSize.height - 16)),
    }),
    [viewportSize.height, viewportSize.width, windowState.height, windowState.width],
  );

  const { onPointerDown } = useAIAssistantDrag({
    position: windowPosition,
    size: frameSize,
    onPositionChange: onWindowPositionChange,
  });

  useEffect(() => {
    const next = clampAIAssistantPosition(windowPosition, frameSize);
    if (next.x !== windowPosition.x || next.y !== windowPosition.y) {
      onWindowPositionChange(next);
    }
  }, [frameSize, onWindowPositionChange, windowPosition]);

  return (
    <section
      className="app-surface-floating pointer-events-auto fixed z-[70] overflow-hidden rounded-[28px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_70%,transparent)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-secondary)_90%,transparent),color-mix(in_srgb,var(--theme-bg-primary)_86%,transparent))] shadow-[0_22px_72px_color-mix(in_srgb,black_22%,transparent)] backdrop-blur-xl"
      style={{
        width: `${frameSize.width}px`,
        height: `${frameSize.height}px`,
        left: `${windowPosition.x}px`,
        top: `${windowPosition.y}px`,
      }}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(24rem_circle_at_top_right,color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent),transparent_56%),radial-gradient(22rem_circle_at_bottom_left,color-mix(in_srgb,var(--theme-accent-secondary)_8%,transparent),transparent_62%)] opacity-90" />

      <div className="relative flex h-full min-h-0 flex-col">
        <header className="relative shrink-0 border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_60%,transparent)] px-3.5 pb-1.5 pt-3">
          <div
            aria-hidden="true"
            onPointerDown={onPointerDown}
            className="absolute left-1/2 top-1 h-2.5 w-11 -translate-x-1/2 cursor-grab rounded-full [touch-action:none] active:cursor-grabbing"
          >
            <span className="block h-0.5 w-full rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)]" />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[14px] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,var(--theme-bg-secondary)_92%)] text-[var(--theme-accent-primary)]">
              <Bot className="h-4 w-4" />
            </div>

            <div className="min-w-0 flex flex-1 items-center gap-2 overflow-hidden whitespace-nowrap">
              <div className="shrink-0 font-semibold text-[var(--theme-text-primary)]">
                {t("aiAssistant.title")}
              </div>
              {pageTitle ? (
                <div className="min-w-0 overflow-hidden">
                  <ContextChip value={pageTitle} />
                </div>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-0">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title={t("aiAssistant.decrease")}
                className="h-6 w-6 rounded-full text-[var(--theme-text-secondary)]"
                onClick={() => onResize(-40)}
              >
                <Minus className="h-2.5 w-2.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title={t("aiAssistant.increase")}
                className="h-6 w-6 rounded-full text-[var(--theme-text-secondary)]"
                onClick={() => onResize(40)}
              >
                <Plus className="h-2.5 w-2.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title={t("aiAssistant.minimize")}
                className="h-6 w-6 rounded-full text-[var(--theme-text-secondary)]"
                onClick={onMinimize}
              >
                <Minimize2 className="h-2.5 w-2.5" />
              </Button>
            </div>
          </div>
        </header>

        {pendingConfirmPreview ? (
          <div className="shrink-0 border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_60%,transparent)] px-4 py-3">
            <div className="rounded-[20px] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-warning)_10%,var(--theme-bg-secondary)_90%),color-mix(in_srgb,var(--theme-warning)_6%,var(--theme-bg-primary)_94%))] p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-[var(--theme-text-primary)]">
                    {t("aiAssistant.confirmTitle")}
                  </div>
                  <div className="mt-1 text-[10px] leading-5 text-[var(--theme-text-secondary)]">
                    {t("aiAssistant.confirmHint")}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-full px-3 text-[10px]"
                    onClick={onCancelPending}
                  >
                    {t("aiAssistant.cancel")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 rounded-full px-3 text-[10px]"
                    onClick={onConfirmPending}
                    disabled={busy}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {t("aiAssistant.confirm")}
                  </Button>
                </div>
              </div>

              <pre className="mt-3 max-h-[132px] overflow-auto whitespace-pre-wrap rounded-[16px] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_44%,transparent)] px-3 py-2.5 font-[inherit] text-[10px] leading-5 text-[var(--theme-text-primary)]">
                {pendingConfirmPreview}
              </pre>
            </div>
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 px-3 pb-3 pt-1.5">
          <AIAssistantChatPanel
            messages={messages}
            activeEvents={activeEvents}
            activeRunId={activeRunId}
            activeRunStatus={activeRunStatus}
            busy={busy}
            providerDisabledReason={providerDisabledReason}
            modelValue={modelValue}
            modelOptions={modelOptions}
            reasoningValue={reasoningValue}
            modelPlaceholder={modelPlaceholder}
            onSend={onSend}
            onStop={onStop}
            onClear={onClear}
            onModelChange={onModelChange}
            onReasoningChange={onReasoningChange}
          />
        </div>
      </div>
    </section>
  );
}
