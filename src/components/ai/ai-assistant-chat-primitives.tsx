import type { ReactNode } from "react";
import { Check, LoaderCircle } from "lucide-react";
import type { TranslateFn } from "@i18n/messages";
import type { RunEvent } from "@services/api/ai";
import type { AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";
import { cn } from "@utils/cn";

type AssistantSelectRowProps = {
  label: string;
  selected?: boolean;
  icon?: ReactNode;
};

type MessageBubbleProps = {
  message: AIAssistantMessage;
  locale: string;
  t: TranslateFn;
  showActions?: boolean;
  busy?: boolean;
  onContinue?: () => void;
  onQuote?: () => void;
  onCopy?: () => void;
};

type MessageActionBarProps = {
  busy: boolean;
  t: TranslateFn;
  onContinue: () => void;
  onQuote: () => void;
  onCopy: () => void;
};

function formatTime(timestamp: number, locale: string) {
  return new Date(timestamp).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AssistantSelectRow({
  label,
  selected = false,
  icon = null,
}: AssistantSelectRowProps) {
  return (
    <div className="flex w-full items-center gap-2">
      {icon ? (
        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[var(--theme-text-secondary)]">
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 truncate">{label}</span>
      {selected ? (
        <span className="ml-auto flex h-4 w-4 shrink-0 items-center justify-center text-[var(--theme-text-primary)]">
          <Check className="h-3.5 w-3.5" />
        </span>
      ) : null}
    </div>
  );
}

function ActionPillButton({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-7 items-center rounded-full px-2.5 text-[11px] text-[var(--theme-text-secondary)] transition-colors hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_18%,transparent)] hover:text-[var(--theme-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {label}
    </button>
  );
}

function MessageActionBar({ busy, t, onContinue, onQuote, onCopy }: MessageActionBarProps) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-[18px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_44%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_10%,transparent)] px-2 py-1.5">
      <ActionPillButton
        label={t("aiAssistant.actionContinue")}
        disabled={busy}
        onClick={onContinue}
      />
      <ActionPillButton label={t("aiAssistant.actionQuote")} onClick={onQuote} />
      <ActionPillButton label={t("aiAssistant.actionCopy")} onClick={onCopy} />
    </div>
  );
}

function ThinkingIndicator({ t }: { t: TranslateFn }) {
  return (
    <div className="flex items-center gap-2 px-1 py-2 text-[12px] text-[var(--theme-text-secondary)]">
      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
      <span>{t("aiAssistant.thinking")}</span>
    </div>
  );
}

export function MessageBubble({
  message,
  locale,
  t,
  showActions = false,
  busy = false,
  onContinue,
  onQuote,
  onCopy,
}: MessageBubbleProps) {
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";
  const isThinking =
    isAssistant &&
    (message.status === "pending" || message.status === "running") &&
    !message.content.trim();

  if (isThinking) {
    return <ThinkingIndicator t={t} />;
  }

  return (
    <div className={cn("flex flex-col", isUser ? "items-end" : "items-start")}>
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
      {showActions && onContinue && onQuote && onCopy ? (
        <MessageActionBar
          busy={busy}
          t={t}
          onContinue={onContinue}
          onQuote={onQuote}
          onCopy={onCopy}
        />
      ) : null}
    </div>
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(record: Record<string, unknown> | null, key: string) {
  const value = record?.[key];
  return typeof value === "string" ? value.trim() : "";
}

function readNumber(record: Record<string, unknown> | null, key: string) {
  const value = record?.[key];
  return typeof value === "number" ? value : null;
}

function shortIdentifier(value: string) {
  const normalized = value.trim();
  if (normalized.length <= 18) {
    return normalized;
  }
  return `${normalized.slice(0, 8)}…${normalized.slice(-6)}`;
}

function compactText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function usageSummary(data: Record<string, unknown> | null) {
  const usage = asRecord(data?.usage);
  const input = readNumber(usage, "input_tokens");
  const output = readNumber(usage, "output_tokens");
  const cached = readNumber(usage, "cached_input_tokens");
  return [
    input === null ? null : `输入 ${input}`,
    output === null ? null : `输出 ${output}`,
    cached === null ? null : `缓存 ${cached}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function mapCategoryLabel(category: string) {
  switch (category) {
    case "session":
      return "session";
    case "task":
      return "task";
    case "command":
      return "cmd";
    case "tool":
      return "tool";
    case "mcp":
      return "mcp";
    case "metrics":
      return "usage";
    case "context":
      return "context";
    case "commentary":
      return "progress";
    default:
      return category;
  }
}

function describeRunEvent(event: RunEvent) {
  const data = asRecord(event.data);
  const item = asRecord(data?.item);
  const itemType = readString(item, "type");
  const itemText = compactText(
    readString(item, "text") ||
      readString(item, "message") ||
      readString(data, "message") ||
      event.detail,
  );
  const usage = usageSummary(data);

  if ((event.title === "turn.completed" || event.category === "metrics") && usage) {
    return {
      title: event.title === "turn.completed" ? "本轮对话已完成" : event.title,
      detail: usage,
      categoryLabel: mapCategoryLabel("metrics"),
    };
  }

  if (event.title === "turn.started") {
    return {
      title: "开始新一轮对话",
      detail: compactText(event.detail),
      categoryLabel: mapCategoryLabel("task"),
    };
  }

  if (event.category === "session") {
    const sessionId =
      readString(data, "thread_id") || readString(data, "session_id") || readString(data, "id");
    if (sessionId) {
      return {
        title: event.title,
        detail: `session ${shortIdentifier(sessionId)}`,
        categoryLabel: mapCategoryLabel(event.category),
      };
    }
  }

  if (itemType === "error" && itemText) {
    return {
      title: "Codex 配置提示",
      detail: itemText,
      categoryLabel: mapCategoryLabel(event.category),
    };
  }

  if ((itemType === "function_call" || itemType === "tool_call") && itemText) {
    return {
      title: "工具步骤完成",
      detail: itemText,
      categoryLabel: mapCategoryLabel(event.category),
    };
  }

  return {
    title: event.title,
    detail: compactText(event.detail),
    categoryLabel: mapCategoryLabel(event.category),
  };
}

export function TimelineEventRow({ event, locale }: { event: RunEvent; locale: string }) {
  const view = describeRunEvent(event);

  return (
    <div className="rounded-[14px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_28%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_8%,transparent)] px-2.5 py-2">
      <div className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <div className="min-w-0 truncate text-[11px] font-medium text-[var(--theme-text-primary)]">
              {view.title}
            </div>
            <div className="shrink-0 rounded-full bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_16%,transparent)] px-1.5 py-0.5 text-[9px] leading-4 text-[var(--theme-text-tertiary)]">
              {view.categoryLabel}
            </div>
            <div className="ml-auto shrink-0 text-[9px] text-[var(--theme-text-tertiary)]">
              {formatTime(event.createdAt, locale)}
            </div>
          </div>
          {view.detail ? (
            <div
              title={view.detail}
              className="mt-1 max-h-[2.6rem] overflow-hidden text-[10px] leading-5 text-[var(--theme-text-secondary)]"
            >
              {view.detail}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
