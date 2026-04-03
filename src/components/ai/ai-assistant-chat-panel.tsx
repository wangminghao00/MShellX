"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, LoaderCircle, RotateCcw, SendHorizontal, Square, Trash2 } from "lucide-react";
import { Button } from "@components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import type { TranslateFn } from "@i18n/messages";
import type { AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";
import { useI18n } from "@hooks/app/use-i18n";
import { cn } from "@utils/cn";

type AIAssistantChatPanelProps = {
  messages: AIAssistantMessage[];
  activeRunId: string | null;
  activeRunStatus: string | null;
  busy: boolean;
  runtimeProviderName: string | null;
  runtimeModel: string;
  runtimeReasoningEffort: string;
  modelOptions: string[];
  runtimeLockedReason: string | null;
  onSend: (value: string) => void;
  onStop: () => void;
  onRetry: () => void;
  onClear: () => void;
  onRuntimeModelChange: (value: string) => void;
  onRuntimeReasoningChange: (value: string) => void;
};

function formatTime(timestamp: number, locale: string) {
  return new Date(timestamp).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function MessageBubble({
  message,
  locale,
  t,
}: {
  message: AIAssistantMessage;
  locale: string;
  t: TranslateFn;
}) {
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";

  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[88%] rounded-[18px] px-3.5 py-3",
          isUser
            ? "bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-accent-primary)_14%,transparent),color-mix(in_srgb,var(--theme-accent-primary)_8%,transparent))] text-[var(--theme-text-primary)]"
            : isAssistant
              ? "bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_26%,transparent)] text-[var(--theme-text-primary)]"
              : "bg-[color:color-mix(in_srgb,var(--theme-warning)_8%,var(--theme-bg-primary)_92%)] text-[var(--theme-text-primary)]",
        )}
      >
        <div className="mb-2 flex items-center justify-between gap-3 text-[10px] text-[var(--theme-text-secondary)]">
          <span className="font-medium">
            {isUser
              ? t("aiAssistant.roleUser")
              : isAssistant
                ? t("aiAssistant.roleAssistant")
                : t("aiAssistant.roleSystem")}
          </span>
          <span>{formatTime(message.createdAt, locale)}</span>
        </div>

        <div className="whitespace-pre-wrap break-words text-[12px] leading-6">
          {message.content}
        </div>
      </div>
    </div>
  );
}

function reasoningLabel(value: string, t: TranslateFn) {
  switch (value) {
    case "low":
      return t("aiAssistant.reasoningLow");
    case "medium":
      return t("aiAssistant.reasoningMedium");
    case "high":
      return t("aiAssistant.reasoningHigh");
    case "xhigh":
      return t("aiAssistant.reasoningXhigh");
    default:
      return value;
  }
}

const compactSelectTriggerClass =
  "h-7 min-w-0 shrink-0 rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_42%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_10%,transparent)] px-2.5 text-[10px] font-medium shadow-none transition-colors hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_16%,transparent)] focus:ring-0";

export function AIAssistantChatPanel({
  messages,
  activeRunId,
  activeRunStatus,
  busy,
  runtimeProviderName,
  runtimeModel,
  runtimeReasoningEffort,
  modelOptions,
  runtimeLockedReason,
  onSend,
  onStop,
  onRetry,
  onClear,
  onRuntimeModelChange,
  onRuntimeReasoningChange,
}: AIAssistantChatPanelProps) {
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState("");
  const historyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = historyRef.current;
    if (!element) {
      return;
    }

    element.scrollTo({
      top: element.scrollHeight,
      behavior: messages.length > 1 ? "smooth" : "auto",
    });
  }, [messages]);

  const handleSubmit = () => {
    const value = draft.trim();
    if (!value) {
      return;
    }
    onSend(value);
    setDraft("");
  };

  const showRetry =
    !busy &&
    activeRunId &&
    (activeRunStatus === "failed" ||
      activeRunStatus === "canceled" ||
      activeRunStatus === "cancelled");

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={historyRef}
        className="min-h-0 flex-1 overflow-y-auto px-1 py-1 [scrollbar-gutter:stable]"
      >
        <div className="space-y-3">
          {messages.length > 0 ? (
            <div className="space-y-3">
              {messages.map((message) => (
                <MessageBubble key={message.id} message={message} locale={locale} t={t} />
              ))}
            </div>
          ) : (
            <div className="flex min-h-[180px] items-center justify-center px-5 py-4 text-center">
              <div className="max-w-[17rem]">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)] text-[var(--theme-accent-primary)]">
                  <Bot className="h-4.5 w-4.5" />
                </div>
                <div className="mt-3 text-sm font-semibold text-[var(--theme-text-primary)]">
                  {t("aiAssistant.empty")}
                </div>
                <div className="mt-2 text-[11px] leading-6 text-[var(--theme-text-secondary)]">
                  {t("aiAssistant.emptyHint")}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-[color:color-mix(in_srgb,var(--theme-border-primary)_46%,transparent)] px-0.5 pb-1.5 pt-2">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "enter") {
              event.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={t("aiAssistant.inputPlaceholder")}
          className="min-h-[72px] w-full resize-none rounded-[16px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_40%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_14%,transparent)] px-3 py-2.5 text-[12px] leading-6 text-[var(--theme-text-primary)] outline-none placeholder:text-[var(--theme-text-tertiary)]"
        />

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {runtimeProviderName ? (
              <span
                title={runtimeProviderName}
                className="inline-flex h-7 max-w-[5rem] shrink-0 items-center truncate rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_56%,transparent)] px-2.5 text-[10px] text-[var(--theme-text-secondary)]"
              >
                {runtimeProviderName}
              </span>
            ) : null}

            <Select
              value={runtimeModel}
              onValueChange={onRuntimeModelChange}
              disabled={Boolean(runtimeLockedReason) || busy}
            >
              <SelectTrigger
                title={runtimeLockedReason ?? t("aiAssistant.runtimeModel")}
                className={cn(compactSelectTriggerClass, "!w-[6.5rem]")}
              >
                <SelectValue placeholder={t("aiAssistant.runtimeModel")} />
              </SelectTrigger>
              <SelectContent className="min-w-[6.5rem]">
                {modelOptions.map((option) => (
                  <SelectItem key={option} value={option} className="text-xs">
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={runtimeReasoningEffort}
              onValueChange={onRuntimeReasoningChange}
              disabled={Boolean(runtimeLockedReason) || busy}
            >
              <SelectTrigger
                title={runtimeLockedReason ?? t("aiAssistant.runtimeReasoning")}
                className={cn(compactSelectTriggerClass, "!w-[4.5rem]")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="min-w-[4.5rem]">
                {["low", "medium", "high", "xhigh"].map((option) => (
                  <SelectItem key={option} value={option} className="text-xs">
                    {reasoningLabel(option, t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="ml-auto flex shrink-0 items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClear}
              className="h-7 rounded-full px-2.5 text-[10px]"
            >
              <Trash2 className="h-3 w-3" />
              {t("aiAssistant.clear")}
            </Button>

            {showRetry ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRetry}
                className="h-7 rounded-full px-2.5 text-[10px]"
              >
                <RotateCcw className="h-3 w-3" />
                {t("aiAssistant.retry")}
              </Button>
            ) : null}

            {busy ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onStop}
                className="h-7 rounded-full px-2.5 text-[10px]"
              >
                <Square className="h-3 w-3" />
                {t("aiAssistant.stop")}
              </Button>
            ) : null}

            <Button
              type="button"
              size="sm"
              onClick={handleSubmit}
              className="h-7 rounded-full px-3 text-[10px]"
              disabled={!draft.trim() || busy}
            >
              {busy ? (
                <LoaderCircle className="h-3 w-3 animate-spin" />
              ) : (
                <SendHorizontal className="h-3 w-3" />
              )}
              {t("aiAssistant.send")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
