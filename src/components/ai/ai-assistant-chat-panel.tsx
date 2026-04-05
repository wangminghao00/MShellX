"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Brain,
  ChevronDown,
  ChevronUp,
  Bot,
  LoaderCircle,
  Plus,
  SendHorizontal,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import {
  AssistantSelectRow,
  MessageBubble,
  TimelineEventRow,
} from "@components/ai/ai-assistant-chat-primitives";
import { Button } from "@components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import type { ChatTaskHint, RunEvent } from "@services/api/ai";
import type { AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";
import { useI18n } from "@hooks/app/use-i18n";
import { cn } from "@utils/cn";

export type AIAssistantSendOptions = {
  taskHint?: ChatTaskHint;
  model?: string;
  reasoningEffort?: string;
};

type AIAssistantChatPanelProps = {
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
  onSend: (value: string, options?: AIAssistantSendOptions) => void;
  onStop: () => void;
  onClear: () => void;
  onModelChange: (value: string) => void;
  onReasoningChange: (value: string) => void;
};

const compactSelectTriggerClass =
  "h-7 min-w-0 shrink-0 rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_42%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_10%,transparent)] px-2.5 text-[10px] font-medium shadow-none transition-colors hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_16%,transparent)] focus:ring-0";
const AUTO_REASONING_VALUE = "__auto_reasoning__";

export function AIAssistantChatPanel({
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
  onSend,
  onStop,
  onClear,
  onModelChange,
  onReasoningChange,
}: AIAssistantChatPanelProps) {
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState("");
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const historyRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const quickActionsRef = useRef<HTMLDivElement | null>(null);
  const controlsRowRef = useRef<HTMLDivElement | null>(null);
  const actionBarRef = useRef<HTMLDivElement | null>(null);
  const modelMeasureRef = useRef<HTMLSpanElement | null>(null);
  const reasoningMeasureRef = useRef<HTMLSpanElement | null>(null);
  const sendDisabled = busy || Boolean(providerDisabledReason);
  const [layoutMetrics, setLayoutMetrics] = useState({
    controlsWidth: 0,
    actionsWidth: 0,
    quickWidth: 0,
    modelLabelWidth: 0,
    reasoningLabelWidth: 0,
  });
  const normalizedModelOptions = useMemo(() => {
    const result: string[] = [];
    for (const option of modelOptions) {
      const normalized = option.trim();
      if (!normalized || result.includes(normalized)) {
        continue;
      }
      result.push(normalized);
    }
    return result;
  }, [modelOptions]);
  const resolvedModelValue = useMemo(() => {
    const current = modelValue.trim();
    if (normalizedModelOptions.length === 0) {
      return current;
    }
    if (current && normalizedModelOptions.includes(current)) {
      return current;
    }
    return normalizedModelOptions[0];
  }, [modelValue, normalizedModelOptions]);

  useEffect(() => {
    if (!quickActionsOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!quickActionsRef.current?.contains(event.target as Node)) {
        setQuickActionsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setQuickActionsOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [quickActionsOpen]);

  useEffect(() => {
    const element = historyRef.current;
    if (!element) {
      return;
    }

    const isStreaming = activeRunStatus === "pending" || activeRunStatus === "running";

    element.scrollTo({
      top: element.scrollHeight,
      behavior: isStreaming ? "auto" : messages.length > 1 ? "smooth" : "auto",
    });
  }, [activeRunStatus, messages]);

  const handleSubmit = () => {
    const value = draft.trim();
    if (!value) {
      return;
    }
    onSend(value, {
      model: resolvedModelValue || undefined,
      reasoningEffort: reasoningValue.trim() || undefined,
    });
    setDraft("");
  };

  const latestActionableAssistantId = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message.role === "assistant" && message.content.trim()) {
        return message.id;
      }
    }
    return null;
  }, [messages]);

  const quickActions = useMemo(
    () => [
      {
        id: "readPage",
        icon: <Sparkles className="h-3.5 w-3.5" />,
        label: t("aiAssistant.readPage"),
        prompt: t("aiAssistant.quickPromptReadPage"),
        taskHint: "general" as const,
      },
      {
        id: "readData",
        icon: <Sparkles className="h-3.5 w-3.5" />,
        label: t("aiAssistant.readData"),
        prompt: t("aiAssistant.quickPromptReadData"),
        taskHint: "general" as const,
      },
      {
        id: "applyChanges",
        icon: <Sparkles className="h-3.5 w-3.5" />,
        label: t("aiAssistant.applyChanges"),
        prompt: t("aiAssistant.quickPromptApplyChanges"),
        taskHint: "code" as const,
      },
    ],
    [t],
  );
  const reasoningOptions = useMemo(
    () => [
      {
        value: AUTO_REASONING_VALUE,
        label: t("aiAssistant.reasoningAuto"),
        icon: null,
      },
      {
        value: "low",
        label: t("aiAssistant.reasoningLow"),
        icon: <Brain className="h-3.5 w-3.5" />,
      },
      {
        value: "medium",
        label: t("aiAssistant.reasoningMedium"),
        icon: <Brain className="h-3.5 w-3.5" />,
      },
      {
        value: "high",
        label: t("aiAssistant.reasoningHigh"),
        icon: <Brain className="h-3.5 w-3.5" />,
      },
      {
        value: "xhigh",
        label: t("aiAssistant.reasoningXhigh"),
        icon: <Brain className="h-3.5 w-3.5" />,
      },
    ],
    [t],
  );
  const selectedReasoningValue = reasoningValue.trim() || AUTO_REASONING_VALUE;
  const selectedReasoningLabel = useMemo(
    () =>
      reasoningOptions.find((option) => option.value === selectedReasoningValue)?.label ??
      t("aiAssistant.reasoningAuto"),
    [reasoningOptions, selectedReasoningValue, t],
  );
  const reasoningControlWidth = useMemo(() => {
    const desired = layoutMetrics.reasoningLabelWidth + 34;
    return Math.min(96, Math.max(64, desired));
  }, [layoutMetrics.reasoningLabelWidth]);
  const modelControlWidth = useMemo(() => {
    const desired = layoutMetrics.modelLabelWidth + 34;
    const reserved =
      layoutMetrics.actionsWidth + layoutMetrics.quickWidth + reasoningControlWidth + 18;
    const available =
      layoutMetrics.controlsWidth > 0
        ? Math.max(88, layoutMetrics.controlsWidth - reserved)
        : 160;
    return Math.min(220, Math.max(88, Math.min(desired, available)));
  }, [
    layoutMetrics.actionsWidth,
    layoutMetrics.controlsWidth,
    layoutMetrics.modelLabelWidth,
    layoutMetrics.quickWidth,
    reasoningControlWidth,
  ]);

  useEffect(() => {
    const measure = () => {
      setLayoutMetrics({
        controlsWidth: controlsRowRef.current?.clientWidth ?? 0,
        actionsWidth: actionBarRef.current?.offsetWidth ?? 0,
        quickWidth: quickActionsRef.current?.offsetWidth ?? 0,
        modelLabelWidth: modelMeasureRef.current?.offsetWidth ?? 0,
        reasoningLabelWidth: reasoningMeasureRef.current?.offsetWidth ?? 0,
      });
    };

    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => {
        window.removeEventListener("resize", measure);
      };
    }

    const observer = new ResizeObserver(() => {
      measure();
    });

    for (const element of [
      controlsRowRef.current,
      actionBarRef.current,
      quickActionsRef.current,
      modelMeasureRef.current,
      reasoningMeasureRef.current,
    ]) {
      if (element) {
        observer.observe(element);
      }
    }

    return () => {
      observer.disconnect();
    };
  }, [resolvedModelValue, selectedReasoningLabel]);

  const visibleEvents = useMemo(
    () => [...activeEvents].slice(-12).reverse(),
    [activeEvents],
  );
  const showActivityPanel =
    Boolean(activeRunId) &&
    (activeEvents.length > 0 ||
      activeRunStatus === "pending" ||
      activeRunStatus === "running");

  function insertQuote(content: string) {
    const normalized = content.trim();
    if (!normalized) {
      return;
    }
    const quoted = normalized.replace(/\s*\n+\s*/g, " / ");
    setDraft((current) => `${current.trim() ? `${current.trim()} ` : ""}"${quoted}" `);
    queueMicrotask(() => {
      textareaRef.current?.focus();
    });
    toast.success(t("aiAssistant.quoteInserted"));
  }

  async function copyMessage(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      toast.success(t("aiAssistant.copySuccess"));
    } catch {
      toast.error(t("aiAssistant.copyFailed"));
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {showActivityPanel ? (
        <section className="mb-2 rounded-[18px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_42%,transparent)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-primary)_10%,transparent),color-mix(in_srgb,var(--theme-bg-primary)_5%,transparent))] px-3 py-2">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 text-left"
            onClick={() => setTimelineOpen((current) => !current)}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[var(--theme-text-primary)]">
                {t("aiAssistant.activityTitle")}
              </div>
            </div>
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_42%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_10%,transparent)] text-[var(--theme-text-secondary)]">
              {timelineOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </div>
          </button>

          {timelineOpen ? (
            activeEvents.length > 0 ? (
              <div className="mt-2 max-h-[7.5rem] space-y-1.5 overflow-y-auto pr-1 [scrollbar-gutter:stable]">
                {visibleEvents.map((event) => (
                  <TimelineEventRow key={event.id} event={event} locale={locale} />
                ))}
              </div>
            ) : (
              <div className="mt-2 text-[10px] text-[var(--theme-text-secondary)]">
                {t("aiAssistant.activityWaiting")}
              </div>
            )
          ) : null}
        </section>
      ) : null}

      <div
        ref={historyRef}
        className="min-h-0 flex-1 overflow-y-auto px-1 py-1 [scrollbar-gutter:stable]"
      >
        <div className="space-y-3">
          {messages.length > 0 ? (
            <div className="space-y-3">
              {messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  locale={locale}
                  t={t}
                  busy={sendDisabled}
                  showActions={message.id === latestActionableAssistantId}
                  onContinue={() =>
                    onSend(t("aiAssistant.actionContinue"), {
                      model: resolvedModelValue || undefined,
                      reasoningEffort: reasoningValue.trim() || undefined,
                    })
                  }
                  onQuote={() => insertQuote(message.content)}
                  onCopy={() => {
                    void copyMessage(message.content);
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="flex min-h-[180px] items-center justify-center px-5 py-4 text-center">
              <div className="max-w-[17rem]">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)] text-[var(--theme-accent-primary)]">
                  <Bot className="h-4.5 w-4.5" />
                </div>
                <div className="mt-3 text-[12px] font-semibold text-[var(--theme-text-primary)]">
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
          ref={textareaRef}
          value={draft}
          rows={1}
          onChange={(event) => setDraft(event.target.value.replace(/\r?\n/g, " "))}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={t("aiAssistant.inputPlaceholder")}
          className="h-[4.5rem] min-h-0 w-full resize-none rounded-[16px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_40%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_14%,transparent)] px-3 py-3 text-[12px] leading-6 text-[var(--theme-text-primary)] outline-none placeholder:text-[var(--theme-text-tertiary)]"
        />

        <div ref={controlsRowRef} className="mt-2 flex items-center gap-1.5 overflow-hidden">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            <div ref={quickActionsRef} className="relative">
              {quickActionsOpen ? (
                <div className="absolute bottom-[calc(100%+0.5rem)] left-0 z-20 w-44 rounded-[18px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_46%,transparent)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-secondary)_96%,transparent),color-mix(in_srgb,var(--theme-bg-primary)_94%,transparent))] p-2 shadow-[0_18px_40px_color-mix(in_srgb,black_18%,transparent)] backdrop-blur-xl">
                  <div className="mb-2 text-[10px] font-medium uppercase tracking-[0.18em] text-[var(--theme-text-tertiary)]">
                    {t("aiAssistant.quickActionsTitle")}
                  </div>
                  <div className="grid gap-1">
                    {quickActions.map((action) => (
                      <button
                        key={action.id}
                        type="button"
                        disabled={sendDisabled}
                        onClick={() => {
                          setQuickActionsOpen(false);
                          onSend(action.prompt, {
                            taskHint: action.taskHint,
                            model: resolvedModelValue || undefined,
                            reasoningEffort: reasoningValue.trim() || undefined,
                          });
                        }}
                        className="flex items-center gap-2 rounded-[14px] px-2.5 py-2 text-left text-[11px] text-[var(--theme-text-secondary)] transition-colors hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_16%,transparent)] hover:text-[var(--theme-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {action.icon}
                        <span className="font-medium">{action.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={sendDisabled}
                title={t("aiAssistant.quickActionsTitle")}
                className="h-7 w-7 rounded-full border-0 bg-transparent text-[var(--theme-text-secondary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_14%,transparent)]"
                onClick={() => setQuickActionsOpen((current) => !current)}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>

            <div className="shrink-0" style={{ width: `${modelControlWidth}px` }}>
              <Select
                value={resolvedModelValue}
                onValueChange={onModelChange}
                disabled={normalizedModelOptions.length === 0}
              >
                <SelectTrigger
                  title={modelPlaceholder}
                  className="h-7 w-full rounded-full border-0 bg-transparent px-1 pr-6 text-[12px] font-medium text-[var(--theme-text-secondary)] shadow-none hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_14%,transparent)] focus:ring-0 [&>span]:overflow-hidden [&>span]:text-ellipsis [&>span]:whitespace-nowrap"
                >
                  <SelectValue placeholder={modelPlaceholder} />
                </SelectTrigger>
                <SelectContent className="min-w-[12rem] rounded-[18px] p-1.5">
                  <div className="px-3 pb-2 pt-1 text-[12px] font-medium text-[var(--theme-text-secondary)]">
                    {t("aiAssistant.selectModelTitle")}
                  </div>
                  {normalizedModelOptions.map((option) => (
                    <SelectItem
                      key={option}
                      value={option}
                      className={cn(
                        "[&>*:last-child]:w-full [&>span:first-child]:hidden !rounded-[12px] !px-3 !py-2 text-[12px]",
                        option === resolvedModelValue &&
                          "bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_18%,transparent)]",
                      )}
                    >
                      <AssistantSelectRow
                        label={option}
                        selected={option === resolvedModelValue}
                      />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="shrink-0" style={{ width: `${reasoningControlWidth}px` }}>
              <Select
                value={selectedReasoningValue}
                onValueChange={(value) =>
                  onReasoningChange(value === AUTO_REASONING_VALUE ? "" : value)
                }
              >
                <SelectTrigger
                  title={t("aiAssistant.runtimeReasoning")}
                  className={cn(
                    compactSelectTriggerClass,
                    "h-7 w-full border-0 bg-transparent px-1 pr-6 text-[12px] font-medium text-[var(--theme-text-secondary)] shadow-none hover:!bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_14%,transparent)] [&>span]:overflow-hidden [&>span]:text-ellipsis [&>span]:whitespace-nowrap",
                  )}
                >
                  <SelectValue placeholder={t("aiAssistant.reasoningAuto")} />
                </SelectTrigger>
                <SelectContent className="min-w-[10rem] rounded-[18px] p-1.5">
                  <div className="px-3 pb-2 pt-1 text-[12px] font-medium text-[var(--theme-text-secondary)]">
                    {t("aiAssistant.selectReasoningTitle")}
                  </div>
                  {reasoningOptions.map((option) => {
                    return (
                      <SelectItem
                        key={option.value}
                        value={option.value}
                        className={cn(
                          "[&>*:last-child]:w-full [&>span:first-child]:hidden !rounded-[12px] !px-3 !py-2 text-[12px]",
                          option.value === selectedReasoningValue &&
                            "bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_18%,transparent)]",
                        )}
                      >
                        <AssistantSelectRow
                          label={option.label}
                          icon={option.icon}
                          selected={option.value === selectedReasoningValue}
                        />
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div ref={actionBarRef} className="ml-auto flex shrink-0 items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClear}
              title={t("aiAssistant.clear")}
              className="h-7 w-7 rounded-full"
            >
              <Trash2 className="h-3 w-3" />
            </Button>

            {busy ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onStop}
                title={t("aiAssistant.stop")}
                className="h-7 w-7 rounded-full"
              >
                <Square className="h-3 w-3" />
              </Button>
            ) : null}

            <Button
              type="button"
              size="icon-sm"
              onClick={handleSubmit}
              title={t("aiAssistant.send")}
              className="h-7 w-7 rounded-full"
              disabled={!draft.trim() || sendDisabled}
            >
              {busy ? (
                <LoaderCircle className="h-3 w-3 animate-spin" />
              ) : (
                <SendHorizontal className="h-3 w-3" />
              )}
            </Button>
          </div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 -z-10 opacity-0"
      >
        <span
          ref={modelMeasureRef}
          className="inline-block whitespace-pre px-1 text-[12px] font-medium"
        >
          {resolvedModelValue || modelPlaceholder}
        </span>
        <span
          ref={reasoningMeasureRef}
          className="inline-block whitespace-pre px-1 text-[12px] font-medium"
        >
          {selectedReasoningLabel}
        </span>
      </div>
    </div>
  );
}
