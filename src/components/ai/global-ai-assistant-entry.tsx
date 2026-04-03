"use client";

import dynamic from "next/dynamic";
import { Bot, Sparkles } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { useAIAssistantStore } from "@stores/assistant/use-ai-assistant-store";
import { useConfigStore } from "@stores/config/use-config-store";
import { cn } from "@utils/cn";
import { useAIAssistantDrag } from "./ai-assistant-drag";

const GlobalAIAssistantPanel = dynamic(
  () => import("./global-ai-assistant-panel").then((mod) => mod.GlobalAIAssistantPanel),
  { ssr: false },
);

const SSR_FALLBACK_POSITION = { x: 24, y: 96 };
const AI_ASSISTANT_ENTRY_SIZE = 56;

export function GlobalAIAssistantEntry() {
  const { t } = useI18n();
  const enabled = useConfigStore((state) => state.config.aiAssistantEnabled);
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const position = useAIAssistantStore((state) => state.position);
  const windowState = useAIAssistantStore((state) => state.window);
  const setPosition = useAIAssistantStore((state) => state.setPosition);
  const setWindowOpen = useAIAssistantStore((state) => state.setWindowOpen);
  const setWindowMinimized = useAIAssistantStore((state) => state.setWindowMinimized);
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

  const { onPointerDown, consumeSuppressClick } = useAIAssistantDrag({
    position,
    size: { width: AI_ASSISTANT_ENTRY_SIZE, height: AI_ASSISTANT_ENTRY_SIZE },
    onPositionChange: setPosition,
  });

  if (!enabled) return null;

  const shouldShowEntry = hydrated ? !windowState.open || windowState.minimized : true;

  return (
    <>
      {shouldShowEntry ? (
        <button
          type="button"
          onPointerDown={onPointerDown}
          onClick={() => {
            if (consumeSuppressClick()) return;
            setWindowOpen(true);
            setWindowMinimized(false);
          }}
          className={cn(
            "pointer-events-auto fixed z-[69] inline-flex h-[56px] w-[56px] items-center justify-center overflow-hidden rounded-[20px] border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_24%,var(--theme-border-primary)_76%)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent),color-mix(in_srgb,var(--theme-bg-primary)_74%,transparent))] text-[var(--theme-accent-primary)] shadow-[0_16px_36px_color-mix(in_srgb,black_18%,transparent),inset_0_1px_0_color-mix(in_srgb,white_16%,transparent)] transition-transform duration-150",
            lowPerfMode ? "hover:scale-100" : "hover:scale-[1.03]",
          )}
          style={{
            left: `${hydrated ? position.x : SSR_FALLBACK_POSITION.x}px`,
            top: `${hydrated ? position.y : SSR_FALLBACK_POSITION.y}px`,
          }}
          title={t("aiAssistant.openEntry")}
        >
          <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(20rem_circle_at_top_right,color-mix(in_srgb,var(--theme-accent-primary)_16%,transparent),transparent_56%)] opacity-80" />
          <span className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_58%,transparent)]">
            <Bot className="h-5 w-5" />
          </span>
          <span className="absolute bottom-2 right-2 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_88%,transparent)] text-[var(--theme-accent-primary)]">
            <Sparkles className="h-2.5 w-2.5" />
          </span>
        </button>
      ) : null}

      {hydrated && windowState.open && !windowState.minimized ? <GlobalAIAssistantPanel /> : null}
    </>
  );
}
