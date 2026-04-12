import { Fragment, type ReactNode } from "react";
import { ArrowRight, Check, Copy, LoaderCircle, Quote } from "lucide-react";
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

type MessageContentSegment =
  | {
      kind: "text";
      content: string;
    }
  | {
      kind: "code";
      content: string;
      language: string;
    };

const COMMAND_BLOCK_LANGUAGES = new Set([
  "bash",
  "sh",
  "shell",
  "zsh",
  "fish",
  "powershell",
  "pwsh",
  "cmd",
  "bat",
  "console",
]);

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

function ActionIconButton({
  label,
  icon,
  onClick,
  disabled = false,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--theme-text-tertiary)] transition-colors hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_14%,transparent)] hover:text-[var(--theme-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
    >
      {icon}
    </button>
  );
}

function MessageActionBar({ busy, t, onContinue, onQuote, onCopy }: MessageActionBarProps) {
  return (
    <div className="mt-1.5 flex items-center gap-1">
      <ActionIconButton
        label={t("aiAssistant.actionContinue")}
        icon={<ArrowRight className="h-3.5 w-3.5" />}
        disabled={busy}
        onClick={onContinue}
      />
      <ActionIconButton
        label={t("aiAssistant.actionQuote")}
        icon={<Quote className="h-3.5 w-3.5" />}
        onClick={onQuote}
      />
      <ActionIconButton
        label={t("aiAssistant.actionCopy")}
        icon={<Copy className="h-3.5 w-3.5" />}
        onClick={onCopy}
      />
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

function normalizeMessageContent(content: string) {
  return content
    .replace(/\r\n?/g, "\n")
    .replace(/^(\s*)\\`\\`\\`([^\n]*)$/gm, "$1```$2");
}

function parseMessageContentSegments(content: string): MessageContentSegment[] {
  const normalized = normalizeMessageContent(content);
  const lines = normalized.split("\n");
  const segments: MessageContentSegment[] = [];
  let textBuffer: string[] = [];
  let codeBuffer: string[] = [];
  let inCodeBlock = false;
  let codeLanguage = "";

  const flushText = () => {
    const content = textBuffer.join("\n");
    if (content.trim() || content.includes("\n")) {
      segments.push({ kind: "text", content });
    }
    textBuffer = [];
  };

  const flushCode = () => {
    segments.push({
      kind: "code",
      content: codeBuffer.join("\n"),
      language: codeLanguage,
    });
    codeBuffer = [];
  };

  for (const line of lines) {
    const fenceMatch = line.trim().match(/^```([a-zA-Z0-9_-]+)?\s*$/);
    if (!fenceMatch) {
      if (inCodeBlock) {
        codeBuffer.push(line);
      } else {
        textBuffer.push(line);
      }
      continue;
    }

    if (inCodeBlock) {
      flushCode();
      inCodeBlock = false;
      codeLanguage = "";
      continue;
    }

    flushText();
    inCodeBlock = true;
    codeLanguage = (fenceMatch[1] ?? "").toLowerCase();
  }

  if (inCodeBlock) {
    flushCode();
  } else {
    flushText();
  }

  return segments.length > 0 ? segments : [{ kind: "text", content: normalized }];
}

function renderInlineCode(text: string, keyPrefix: string) {
  const parts = text.split(/(`[^`\n]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code
          key={`${keyPrefix}-inline-${index}`}
          className="rounded-md bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_22%,transparent)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--theme-text-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={`${keyPrefix}-text-${index}`}>{part}</Fragment>;
  });
}

function MessageContent({ content }: { content: string }) {
  const segments = parseMessageContentSegments(content);

  return (
    <div className="space-y-2 text-[12px] leading-6">
      {segments.map((segment, index) => {
        if (segment.kind === "text") {
          const lines = segment.content.split("\n");
          return (
            <div key={`text-${index}`} className="break-words">
              {lines.map((line, lineIndex) => (
                <Fragment key={`text-${index}-line-${lineIndex}`}>
                  {renderInlineCode(line, `text-${index}-line-${lineIndex}`)}
                  {lineIndex < lines.length - 1 ? <br /> : null}
                </Fragment>
              ))}
            </div>
          );
        }

        const language = segment.language.trim();
        const languageLabel = language || "code";
        const commandLike = COMMAND_BLOCK_LANGUAGES.has(language);

        return (
          <div
            key={`code-${index}`}
            className="overflow-hidden rounded-xl border border-[color:color-mix(in_srgb,var(--theme-border-primary)_48%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_14%,transparent)]"
          >
            <div className="flex items-center justify-between border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_34%,transparent)] px-3 py-1.5 text-[10px] uppercase tracking-[0.12em] text-[var(--theme-text-tertiary)]">
              <span>{commandLike ? "command" : "code"}</span>
              <span className="lowercase">{languageLabel}</span>
            </div>
            <pre className="max-h-56 overflow-auto px-3 py-2.5 text-[11px] leading-5 text-[var(--theme-text-primary)]">
              <code className="font-mono">{segment.content || " "}</code>
            </pre>
          </div>
        );
      })}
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
        <MessageContent content={message.content} />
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

function readBoolean(record: Record<string, unknown> | null, key: string) {
  const value = record?.[key];
  return typeof value === "boolean" ? value : null;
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

function formatStructuredStatus(status: string) {
  switch (status.trim().toLowerCase()) {
    case "started":
      return "已启动";
    case "running":
      return "执行中";
    case "completed":
      return "已完成";
    case "failed":
      return "失败";
    case "ready":
      return "已就绪";
    default:
      return status.trim();
  }
}

function joinStructuredDetail(parts: Array<string | null | undefined>) {
  return parts
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

function describeRouteReason(reason: string) {
  switch (reason.trim()) {
    case "user_selected_provider":
      return "用户显式选择";
    case "auto_model_match":
      return "Auto 模式按模型命中";
    case "auto_task_hint_code_priority":
      return "Auto 模式按代码任务优先级";
    case "auto_task_hint_general_priority":
      return "Auto 模式按通用任务优先级";
    default:
      return reason.trim();
  }
}

function describeRouteMode(mode: string) {
  switch (mode.trim()) {
    case "explicit":
      return "显式 Provider";
    case "auto_targeted":
      return "Auto 定向命中";
    case "auto":
      return "Auto 路由";
    default:
      return mode.trim();
  }
}

function describeRouteStage(stage: string) {
  switch (stage.trim()) {
    case "primary":
      return "主路由";
    case "fallback":
      return "回退路由";
    default:
      return stage.trim();
  }
}

function describeRouteFailureReason(reason: string) {
  switch (reason.trim()) {
    case "missing_model":
      return "缺少可用模型";
    case "open_failed":
      return "Provider 打开失败";
    case "empty_response":
      return "Provider 返回空答复";
    case "provider_attempt_failed":
      return "Provider 执行失败";
    default:
      return reason.trim();
  }
}

function describeProviderKind(kind: string) {
  switch (kind.trim()) {
    case "codex":
      return "Codex";
    case "claudeCode":
      return "Claude Code";
    case "local":
      return "Local";
    default:
      return kind.trim();
  }
}

function describeSessionDiscardReason(reason: string) {
  switch (reason.trim()) {
    case "empty_session_id":
      return "旧会话 ID 为空";
    case "binding_version_mismatch":
      return "旧绑定版本已失效";
    case "workspace_root_mismatch":
      return "工作目录已变化";
    case "config_hash_mismatch":
      return "运行配置已变化";
    default:
      return reason.trim();
  }
}

function describeSessionClearReason(reason: string) {
  switch (reason.trim()) {
    case "language_mismatch":
      return "回复语言与用户不一致";
    case "role_acknowledgement":
      return "回复落入角色确认模板";
    default:
      return reason.trim();
  }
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
    case "route":
      return "route";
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
