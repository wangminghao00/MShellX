"use client";

import { Suspense, lazy, useSyncExternalStore } from "react";
import { Bot } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import { useAIAssistantStore } from "@stores/assistant/use-ai-assistant-store";
import { useConfigStore } from "@stores/config/use-config-store";
import { cn } from "@utils/cn";
import { useAIAssistantDrag } from "./ai-assistant-drag";

const GlobalAIAssistantPanel = lazy(
  () =>
    import("./global-ai-assistant-panel").then((mod) => ({
      default: mod.GlobalAIAssistantPanel,
    })),
);

const SSR_FALLBACK_POSITION = { x: 24, y: 96 };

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
    onPositionChange: setPosition,
  });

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
          lowPerfMode ? "shadow-none hover:scale-100" : "hover:scale-[1.03]",
        )}
        style={{
          left: `${hydrated ? position.x : SSR_FALLBACK_POSITION.x}px`,
          top: `${hydrated ? position.y : SSR_FALLBACK_POSITION.y}px`,
        }}
        title={t("aiAssistant.openEntry")}
      >
        <Bot className="h-5 w-5" />
      </button>

      {hydrated && windowState.open && !windowState.minimized ? (
        <Suspense fallback={null}>
          <GlobalAIAssistantPanel />
        </Suspense>
      ) : null}
    </>
  );
}

