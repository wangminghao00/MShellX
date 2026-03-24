"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlarmClock, FolderTree, Terminal } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { HomeStarDialog } from "./home-star-dialog";
import { peekStartupVncCliRequest } from "@services/api/runtime-sessions";
import { ensureApiSuccess } from "@services/client/tauri-client";

type HomeScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

const CARD_DEFINITIONS = [
  { path: "/workspace", icon: Terminal, titleKey: "homeScreen.workspaceTitle", descKey: "homeScreen.workspaceDesc" },
  { path: "/connections", icon: FolderTree, titleKey: "homeScreen.connectionsTitle", descKey: "homeScreen.connectionsDesc" },
  { path: "/tasks", icon: AlarmClock, titleKey: "homeScreen.tasksTitle", descKey: "homeScreen.tasksDesc" },
] as const;

const STAR_URL = "https://gitee.com/ming-hao-wang1/msell-x";
const STARRED_STORAGE_KEY = "mshellx.home.starred.v1";
const STAR_SEEN_SESSION_KEY = "mshellx.home.starPromptSeen.v1";

function isStarred() {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(STARRED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function wasPromptSeenThisSession() {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.sessionStorage.getItem(STAR_SEEN_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markPromptSeenThisSession() {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(STAR_SEEN_SESSION_KEY, "1");
  } catch {
    // ignore local storage failures
  }
}

function markStarred() {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STARRED_STORAGE_KEY, "1");
    window.sessionStorage.setItem(STAR_SEEN_SESSION_KEY, "1");
  } catch {
    // ignore local storage failures
  }
}

function openStarUrl() {
  if (typeof window === "undefined") {
    return;
  }
  const opened = window.open(STAR_URL, "_blank", "noopener,noreferrer");
  if (!opened) {
    window.location.href = STAR_URL;
  }
}

export default function HomeScreen({
  active = true,
}: HomeScreenProps) {
  const router = useRouter();
  const { t } = useI18n();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const startupRedirectCheckedRef = useRef(false);
  const starPromptCheckedRef = useRef(false);
  const [starDialogOpen, setStarDialogOpen] = useState(false);

  const cards = useMemo(
    () =>
      CARD_DEFINITIONS.map((card) => ({
        ...card,
        title: t(card.titleKey),
        desc: t(card.descKey),
      })),
    [t],
  );

  useEffect(() => {
    if (!active || startupRedirectCheckedRef.current) {
      return;
    }

    startupRedirectCheckedRef.current = true;
    void peekStartupVncCliRequest()
      .then((response) => {
        const request = ensureApiSuccess(response);
        if (request) {
          router.replace("/workspace");
        }
      })
      .catch(() => undefined);
  }, [active, router]);

  useEffect(() => {
    if (!active || starPromptCheckedRef.current) {
      return;
    }

    starPromptCheckedRef.current = true;
    if (isStarred() || wasPromptSeenThisSession()) {
      return;
    }

    const timer = window.setTimeout(() => {
      setStarDialogOpen(true);
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [active]);

  const handleStarLater = () => {
    markPromptSeenThisSession();
    setStarDialogOpen(false);
  };

  const handleConfirmStar = () => {
    markStarred();
    setStarDialogOpen(false);
    openStarUrl();
  };

  return (
    <>
      <div className="app-surface-card-strong relative flex h-full overflow-hidden rounded-none">
        {lowPerfMode ? null : (
          <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-hover)_36%,transparent),transparent_18%,transparent_84%,color-mix(in_srgb,var(--theme-bg-hover)_20%,transparent))]" />
        )}
        <div className="relative z-10 flex flex-1 items-center justify-center overflow-auto p-4 sm:p-6">
          <div className="mx-auto w-full max-w-5xl space-y-4 sm:space-y-5">
            <div className="px-2 text-center">
              <h2 className="text-4xl font-semibold tracking-[-0.04em] text-[color:var(--theme-text-primary)] sm:text-5xl md:text-6xl">
                MShellX
              </h2>
              <p className="mt-2 text-xs text-[color:var(--theme-text-secondary)] sm:text-sm">
                {t("home.subtitle")}
              </p>
            </div>

            <div className="mx-auto grid max-w-[28rem] grid-cols-2 gap-3 sm:max-w-[34rem] sm:grid-cols-3 sm:gap-4">
              {cards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.path}
                    type="button"
                    className={lowPerfMode
                      ? "app-surface-dense app-interactive-surface flex min-h-[108px] w-full flex-col items-center justify-center gap-2 rounded-[24px] px-3 py-3 text-center sm:min-h-[118px] sm:px-3.5 sm:py-3.5"
                      : "app-surface-card app-interactive-surface flex min-h-[108px] w-full flex-col items-center justify-center gap-2 rounded-[24px] px-3 py-3 text-center sm:min-h-[118px] sm:px-3.5 sm:py-3.5"}
                    onClick={() => router.push(card.path)}
                  >
                    <div className="app-surface-dense inline-flex rounded-xl p-1.5 text-[color:var(--theme-accent-primary)]">
                      <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </div>
                    <div className="w-full min-w-0">
                      <div className="truncate text-[11px] font-semibold leading-tight text-[color:var(--theme-text-primary)] sm:text-xs">
                        {card.title}
                      </div>
                      <div className="mt-1 line-clamp-2 text-[9px] leading-tight text-[color:var(--theme-text-secondary)] sm:text-[10px]">
                        {card.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <HomeStarDialog
        open={starDialogOpen}
        onOpenChange={(open) => {
          setStarDialogOpen(open);
          if (!open) {
            markPromptSeenThisSession();
          }
        }}
        onConfirmStar={handleConfirmStar}
        onLater={handleStarLater}
      />
    </>
  );
}
