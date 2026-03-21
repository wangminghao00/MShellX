"use client";

import { useState } from "react";
import { LoaderCircle, SendHorizontal, Square, Trash2 } from "lucide-react";
import { Button } from "@components/ui/button";
import type { AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";
import { useI18n } from "@hooks/app/use-i18n";

type AIAssistantChatPanelProps = {
  messages: AIAssistantMessage[];
  busy: boolean;
  onSend: (value: string) => void;
  onStop: () => void;
  onClear: () => void;
};

function formatTime(timestamp: number, locale: string) {
  return new Date(timestamp).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AIAssistantChatPanel({
  messages,
  busy,
  onSend,
  onStop,
  onClear,
}: AIAssistantChatPanelProps) {
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState("");

  const handleSubmit = () => {
    const value = draft.trim();
    if (!value) return;
    onSend(value);
    setDraft("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="app-surface-card flex min-h-0 flex-1 flex-col gap-2 overflow-auto rounded-xl p-2.5">
        {messages.length > 0 ? (
          messages.map((message) => (
            <div
              key={message.id}
              className={`rounded-lg border px-2.5 py-2 text-xs ${
                message.role === "user"
                  ? "ml-8 border-[color:color-mix(in_srgb,var(--theme-accent-primary)_35%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,transparent)]"
                  : message.role === "assistant"
                    ? "mr-8 app-surface-card"
                    : "border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_14%,var(--theme-bg-secondary)_86%)]"
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-[var(--theme-text-secondary)]">
                <span className="font-medium">
                  {message.role === "user"
                    ? t("aiAssistant.roleUser")
                    : message.role === "assistant"
                      ? t("aiAssistant.roleAssistant")
                      : t("aiAssistant.roleSystem")}
                </span>
                <span>{formatTime(message.createdAt, locale)}</span>
              </div>
              <div className="whitespace-pre-wrap break-words text-[var(--theme-text-primary)]">
                {message.content}
              </div>
            </div>
          ))
        ) : (
          <div className="flex min-h-[120px] flex-1 items-center justify-center rounded-lg border border-dashed border-[color:var(--theme-border-primary)] px-4 text-center text-[11px] text-[var(--theme-text-secondary)]">
            <div>
              <div className="font-medium">{t("aiAssistant.empty")}</div>
              <div className="mt-1">{t("aiAssistant.emptyHint")}</div>
            </div>
          </div>
        )}
      </div>

      <div className="app-surface-card mt-2.5 rounded-xl p-2">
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
          className="h-20 w-full resize-none bg-transparent px-1 py-1.5 text-xs text-[var(--theme-text-primary)] outline-none placeholder:text-[var(--theme-text-tertiary)]"
        />
        <div className="mt-2 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClear}
            className="h-7 px-2 text-[11px]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t("aiAssistant.clear")}
          </Button>
          <div className="flex items-center gap-1.5">
            {busy ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onStop}
                className="h-7 px-2 text-[11px]"
              >
                <Square className="h-3.5 w-3.5" />
                {t("aiAssistant.stop")}
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              onClick={handleSubmit}
              className="h-7 px-2 text-[11px]"
              disabled={!draft.trim() || busy}
            >
              {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <SendHorizontal className="h-3.5 w-3.5" />}
              {t("aiAssistant.send")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
