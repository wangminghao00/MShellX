"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@components/ui/button";
import { DesktopSessionHeader } from "@components/desktop/desktop-session-header";
import { DesktopSessionView } from "@components/desktop/desktop-session-view";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useI18n } from "@hooks/app/use-i18n";
import {
  closeDesktopSession,
  getDesktopSessionSnapshot,
  openDesktopSession,
  type DesktopProtocol,
  type DesktopSessionDescriptor,
  type DesktopSessionSnapshot,
} from "@services/api/desktop-sessions";
import {
  ensureApiSuccess,
  ensureApiValue,
  isApiSuccess,
  type ApiResponse,
} from "@services/client/tauri-client";

function debugDesktopSession(message: string, data?: Record<string, unknown>) {
  if (process.env.NODE_ENV !== "development") {
    return;
  }
  const suffix = data ? ` ${JSON.stringify(data)}` : "";
  console.info(`[desktop-session] ${message}${suffix}`);
}

function isAuthenticationFailureMessage(message: string | null | undefined) {
  const normalized = (message ?? "").trim().toLowerCase();
  return (
    normalized.includes("authentication failed") ||
    normalized.includes("auth failed") ||
    normalized.includes("password") ||
    normalized.includes("credential") ||
    normalized.includes("logon") ||
    normalized.includes("璁よ瘉澶辫触") ||
    normalized.includes("瀵嗙⒓") ||
    normalized.includes("瀵嗙爜")
  );
}

function isAuthenticationFailureResponse(
  response: ApiResponse<DesktopSessionDescriptor>,
) {
  return response.code === 8001 || isAuthenticationFailureMessage(response.msg);
}

function parseProtocol(value: string | null): DesktopProtocol | null {
  const normalized = value?.trim().toLowerCase();
  return normalized === "rdp" || normalized === "vnc" ? normalized : null;
}

function DesktopSessionScreenContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useI18n();
  const { confirm, prompt } = useAppDialog();
  const [descriptor, setDescriptor] = useState<DesktopSessionDescriptor | null>(null);
  const [headerSnapshot, setHeaderSnapshot] = useState<DesktopSessionSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showPasswordRetry, setShowPasswordRetry] = useState(false);
  const openingRef = useRef(false);
  const releasingRef = useRef(false);
  const closingWindowRef = useRef(false);
  const closeRequestUnlistenRef = useRef<(() => void) | null>(null);
  const closeWindowRef = useRef<(() => Promise<void>) | null>(null);
  const promptedSessionIdsRef = useRef<Set<string>>(new Set());

  const connectionId = searchParams.get("connectionId")?.trim() ?? "";
  const protocol = parseProtocol(searchParams.get("protocol"));

  const passwordPromptTitle =
    locale === "en-US" ? "Re-enter Password" : locale === "zh-TW" ? "重新輸入密碼" : "重新输入密码";
  const passwordPromptMessage =
    locale === "en-US"
      ? "Desktop authentication failed. Enter a new password to retry."
      : locale === "zh-TW"
        ? "桌面連線驗證失敗，請重新輸入密碼後重試。"
        : "桌面连接认证失败，请重新输入密码后重试。";
  const passwordPromptPlaceholder =
    locale === "en-US" ? "Password" : locale === "zh-TW" ? "密碼" : "密码";
  const retryPasswordLabel =
    locale === "en-US" ? "Retry Password" : locale === "zh-TW" ? "重試密碼" : "重试密码";

  const passwordStoreOffer = descriptor?.viewer?.passwordStoreOffer ?? true;
  const hideCloseAlert = descriptor?.viewer?.hideCloseAlert ?? false;

  const closeWindow = useCallback(async () => {
    if (typeof window === "undefined") {
      return;
    }
    if ("__TAURI_INTERNALS__" in window) {
      if (closingWindowRef.current) {
        return;
      }
      closingWindowRef.current = true;
      try {
        closeRequestUnlistenRef.current?.();
        closeRequestUnlistenRef.current = null;
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        await getCurrentWindow().close();
        return;
      } catch {
        closingWindowRef.current = false;
        router.replace("/connections");
        return;
      }
    }

    window.close();
    if (!window.closed) {
      router.replace("/connections");
    }
  }, [router]);

  useEffect(() => {
    closeWindowRef.current = closeWindow;
  }, [closeWindow]);

  const releaseSession = useCallback(async () => {
    if (!descriptor?.sessionId || releasingRef.current) {
      return;
    }
    releasingRef.current = true;
    await closeDesktopSession(descriptor.sessionId)
      .then(ensureApiSuccess)
      .catch(() => undefined);
  }, [descriptor?.sessionId]);

  const promptForPassword = useCallback(async () => {
    return prompt({
      title: passwordPromptTitle,
      message: passwordPromptMessage,
      placeholder: passwordPromptPlaceholder,
      confirmText: retryPasswordLabel,
      cancelText: t("desktopSession.close"),
      inputType: "password",
      trim: false,
    });
  }, [
    passwordPromptMessage,
    passwordPromptPlaceholder,
    passwordPromptTitle,
    prompt,
    retryPasswordLabel,
    t,
  ]);

  const confirmCloseDesktopWindow = useCallback(async () => {
    if (protocol !== "vnc" || hideCloseAlert || !descriptor?.sessionId) {
      return true;
    }
    return confirm({
      title: "Close VNC Session",
      message: "Disconnect this VNC session and close the viewer window?",
      confirmText: "Disconnect",
      cancelText: "Cancel",
    });
  }, [confirm, descriptor?.sessionId, hideCloseAlert, protocol]);

  const attemptOpenDesktopSession = useCallback(
    async (passwordOverride?: string | null) => {
      if (!protocol || !connectionId) {
        return null;
      }
      openingRef.current = true;
      setHeaderSnapshot(null);
      setErrorMessage(null);
      setShowPasswordRetry(false);
      const response = await openDesktopSession({
        connectionId,
        protocol,
        passwordOverride,
      });
      openingRef.current = false;
      if (isApiSuccess(response)) {
        const nextDescriptor = ensureApiValue(response);
        setDescriptor(nextDescriptor);
        debugDesktopSession("open-success", {
          sessionId: nextDescriptor.sessionId,
          protocol: nextDescriptor.protocol,
          connectionId: nextDescriptor.connectionId,
        });
        return nextDescriptor;
      }

      const message = response.msg || `API error ${response.code}`;
      setErrorMessage(message);
      setShowPasswordRetry(isAuthenticationFailureResponse(response));
      debugDesktopSession("open-error", {
        code: response.code,
        message,
      });
      return null;
    },
    [connectionId, protocol],
  );

  const retryWithPassword = useCallback(
    async (currentSessionId?: string | null) => {
      const password = await promptForPassword();
      if (password === null) {
        if (currentSessionId) {
          await closeDesktopSession(currentSessionId)
            .then(ensureApiSuccess)
            .catch(() => undefined);
        }
        await closeWindow();
        return;
      }

      if (currentSessionId) {
        await closeDesktopSession(currentSessionId)
          .then(ensureApiSuccess)
          .catch(() => undefined);
      }
      releasingRef.current = false;
      setDescriptor(null);
      setHeaderSnapshot(null);
      await attemptOpenDesktopSession(password);
    },
    [attemptOpenDesktopSession, closeWindow, promptForPassword],
  );

  const reopenDetachedSession = useCallback(async () => {
    if (!protocol || !connectionId || openingRef.current) {
      return;
    }
    releasingRef.current = false;
    setErrorMessage(null);
    setShowPasswordRetry(false);
    setDescriptor(null);
    setHeaderSnapshot(null);
    await attemptOpenDesktopSession();
  }, [attemptOpenDesktopSession, connectionId, protocol]);

  const disconnectAndCloseWindow = useCallback(async () => {
    const confirmed = await confirmCloseDesktopWindow();
    if (!confirmed) {
      return;
    }
    await releaseSession();
    await closeWindow();
  }, [closeWindow, confirmCloseDesktopWindow, releaseSession]);

  useEffect(() => {
    debugDesktopSession("page-mounted", {
      connectionId,
      protocol,
    });
  }, [connectionId, protocol]);

  useEffect(() => {
    if (!protocol || !connectionId || openingRef.current || descriptor || errorMessage) {
      return;
    }

    let cancelled = false;
    void attemptOpenDesktopSession()
      .then(async (nextDescriptor) => {
        if (!nextDescriptor || !cancelled) {
          return;
        }
        await closeDesktopSession(nextDescriptor.sessionId)
          .then(ensureApiSuccess)
          .catch(() => undefined);
      })
      .catch((error) => {
        if (!cancelled) {
          setErrorMessage(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [attemptOpenDesktopSession, connectionId, descriptor, errorMessage, protocol]);

  useEffect(() => {
    if (!descriptor?.sessionId) {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const response = await getDesktopSessionSnapshot(descriptor.sessionId);
        if (!isApiSuccess(response)) {
          if (!cancelled && response.code === 3001) {
            debugDesktopSession("snapshot-session-missing", {
              sessionId: descriptor.sessionId,
              connectionId,
              protocol,
            });
            await reopenDetachedSession();
          }
          return;
        }
        const snapshot = ensureApiValue(response);
        if (!cancelled) {
          handleSnapshot(snapshot);
        }
      } catch {
        // Ignore transient startup read errors.
      }
    };

    const handleSnapshot = (snapshot: DesktopSessionSnapshot) => {
      setHeaderSnapshot(snapshot);
      if (
        snapshot.state === "connected" ||
        snapshot.state === "ready" ||
        snapshot.state === "degraded"
      ) {
        setShowPasswordRetry(false);
        return;
      }

      if (
        (snapshot.state === "error" || snapshot.state === "disconnected") &&
        isAuthenticationFailureMessage(snapshot.lastError)
      ) {
        setErrorMessage(snapshot.lastError ?? null);
        setShowPasswordRetry(passwordStoreOffer);
        if (
          passwordStoreOffer &&
          !promptedSessionIdsRef.current.has(descriptor.sessionId)
        ) {
          promptedSessionIdsRef.current.add(descriptor.sessionId);
          void retryWithPassword(descriptor.sessionId);
        }
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 1200);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    connectionId,
    descriptor?.sessionId,
    passwordStoreOffer,
    protocol,
    reopenDetachedSession,
    retryWithPassword,
  ]);

  const title = useMemo(() => {
    if (descriptor?.displayName) {
      return descriptor.displayName;
    }
    if (protocol === "vnc") {
      return t("desktopSession.titleVnc");
    }
    if (protocol === "rdp") {
      return t("desktopSession.titleRdp");
    }
    return t("desktopSession.titleDefault");
  }, [descriptor?.displayName, protocol, t]);

  useEffect(() => {
    document.title = title;
  }, [title]);

  const renderDesktopFrame = useCallback(
    (content: ReactNode) => (
      <main
        className={`workspace-shell relative flex h-full min-h-0 flex-col overflow-hidden text-[color:var(--theme-text-primary)] ${
          protocol === "vnc" ? "bg-black" : "bg-[var(--app-page-bg)]"
        }`}
      >
        {protocol === "vnc" ? (
          <>
            <div className="absolute inset-x-0 top-0 z-40">
              <DesktopSessionHeader
                protocol={protocol}
                descriptor={descriptor}
                snapshot={headerSnapshot}
                title={title}
                errorMessage={errorMessage}
              />
            </div>
            <div className="min-h-0 flex-1 pt-8">{content}</div>
          </>
        ) : (
          <>
            <DesktopSessionHeader
              protocol={protocol}
              descriptor={descriptor}
              snapshot={headerSnapshot}
              title={title}
              errorMessage={errorMessage}
            />
            <div className="min-h-0 flex-1">{content}</div>
          </>
        )}
      </main>
    ),
    [descriptor, errorMessage, headerSnapshot, protocol, title],
  );

  useEffect(() => {
    if (descriptor?.viewer?.launchWindowMode !== "maximized" || typeof window === "undefined") {
      return;
    }
    if (!("__TAURI_INTERNALS__" in window)) {
      return;
    }
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().maximize())
      .catch(() => undefined);
  }, [descriptor?.viewer?.launchWindowMode]);

  useEffect(() => {
    if (!descriptor?.sessionId) {
      return;
    }

    if ("__TAURI_INTERNALS__" in window) {
      let disposed = false;
      void import("@tauri-apps/api/window")
        .then(async ({ getCurrentWindow }) => {
          const appWindow = getCurrentWindow();
          return appWindow.onCloseRequested(async (event) => {
            if (disposed || closingWindowRef.current) {
              return;
            }
            event.preventDefault();
            const confirmed = await confirmCloseDesktopWindow();
            if (!confirmed) {
              return;
            }
            await releaseSession();
            await closeWindowRef.current?.();
          });
        })
        .then((off) => {
          if (disposed) {
            off();
            return;
          }
          closeRequestUnlistenRef.current = off;
        })
        .catch(() => undefined);
      return () => {
        disposed = true;
        closeRequestUnlistenRef.current?.();
        closeRequestUnlistenRef.current = null;
      };
    }

    const handleBeforeUnload = () => {
      void releaseSession();
    };
    const handlePageHide = () => {
      void releaseSession();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [confirmCloseDesktopWindow, descriptor?.sessionId, releaseSession]);

  if (!protocol || !connectionId) {
    return renderDesktopFrame(
      <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-8">
        <div className="app-surface-card-strong w-full max-w-lg rounded-[28px] p-6">
          <div className="text-sm font-semibold uppercase tracking-[0.24em] text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]">
            {t("desktopSession.titleDefault")}
          </div>
          <h1 className="mt-3 text-2xl font-semibold text-[color:var(--theme-text-primary)]">
            {t("desktopSession.missingTitle")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {t("desktopSession.missingDesc")}
          </p>
          <div className="mt-5 flex gap-2">
            <Button
              type="button"
              className="rounded-full px-4"
              onClick={() => router.push("/connections")}
            >
              {t("desktopSession.openWorkspace")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="rounded-full px-4"
              onClick={() => {
                void closeWindow();
              }}
            >
              {t("desktopSession.closeWindow")}
            </Button>
          </div>
        </div>
      </div>,
    );
  }

  if (errorMessage) {
    return renderDesktopFrame(
      <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-8">
        <div className="app-surface-card-strong w-full max-w-xl rounded-[28px] p-6">
          <div className="text-sm font-semibold uppercase tracking-[0.24em] text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]">
            {title}
          </div>
          <h1 className="mt-3 text-2xl font-semibold text-[color:var(--theme-text-primary)]">
            {t("desktopSession.missingTitle")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {errorMessage}
          </p>
          <div className="mt-5 flex gap-2">
            {showPasswordRetry ? (
              <Button
                type="button"
                className="rounded-full px-4"
                onClick={() => {
                  void retryWithPassword(descriptor?.sessionId);
                }}
              >
                {retryPasswordLabel}
              </Button>
            ) : null}
            <Button
              type="button"
              className="rounded-full px-4"
              onClick={() => router.push("/connections")}
            >
              {t("desktopSession.openWorkspace")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="rounded-full px-4"
              onClick={() => {
                void disconnectAndCloseWindow();
              }}
            >
              {t("desktopSession.closeWindow")}
            </Button>
          </div>
        </div>
      </div>,
    );
  }

  if (!descriptor) {
    return renderDesktopFrame(
      <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-8">
        <div className="app-surface-card-strong w-full max-w-lg rounded-[28px] p-6">
          <div className="text-sm font-semibold uppercase tracking-[0.24em] text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]">
            {title}
          </div>
          <h1 className="mt-3 text-2xl font-semibold text-[color:var(--theme-text-primary)]">
            {t("desktopSession.detachedViewer")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {protocol === "vnc" ? t("desktopSession.titleVnc") : t("desktopSession.titleRdp")}
          </p>
        </div>
      </div>,
    );
  }

  return renderDesktopFrame(
    <div className="h-full">
      <DesktopSessionView
        sessionId={descriptor.sessionId}
        protocol={protocol}
        viewerConfig={descriptor.viewer ?? null}
        vncParams={descriptor.vncParams ?? null}
        onReconnect={() => reopenDetachedSession()}
        onDisconnect={() => {
          void releaseSession().finally(() => {
            void closeWindow();
          });
        }}
      />
    </div>,
  );
}

export default function DesktopSessionScreen() {
  return (
    <Suspense fallback={null}>
      <DesktopSessionScreenContent />
    </Suspense>
  );
}
