"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@components/ui/dialog";
import { Input } from "@components/ui/input";
import { DesktopSessionHeader } from "@components/desktop/desktop-session-header";
import { DesktopSessionView } from "@components/desktop/desktop-session-view";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useI18n } from "@hooks/app/use-i18n";
import { configDraftFromNode } from "@models/connections/connection-tree";
import { getConnection, updateConnectionConfig } from "@services/api/connections";
import {
  closeDesktopSession,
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

function requiresPasswordRetry(snapshot: DesktopSessionSnapshot) {
  return (
    snapshot.lastFailureKind === "auth" &&
    snapshot.actionRequired === "promptPassword"
  );
}

function parseProtocol(value: string | null): DesktopProtocol | null {
  const normalized = value?.trim().toLowerCase();
  return normalized === "rdp" || normalized === "vnc" ? normalized : null;
}

type PasswordPromptResult = {
  password: string | null;
  remember: boolean;
};

type PasswordPromptState = {
  value: string;
  remember: boolean;
  allowRemember: boolean;
  resolve: (value: PasswordPromptResult) => void;
};

function DesktopSessionScreenContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useI18n();
  const { confirm } = useAppDialog();
  const [descriptor, setDescriptor] = useState<DesktopSessionDescriptor | null>(null);
  const [headerSnapshot, setHeaderSnapshot] = useState<DesktopSessionSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showPasswordRetry, setShowPasswordRetry] = useState(false);
  const [passwordPrompt, setPasswordPrompt] = useState<PasswordPromptState | null>(null);
  const openingRef = useRef(false);
  const releasingRef = useRef(false);
  const closingWindowRef = useRef(false);
  const passwordRetryInFlightRef = useRef(false);
  const closeRequestUnlistenRef = useRef<(() => void) | null>(null);
  const closeWindowRef = useRef<(() => Promise<void>) | null>(null);
  const openAttemptRef = useRef(0);
  const mountedRef = useRef(true);

  const connectionId = searchParams.get("connectionId")?.trim() ?? "";
  const protocol = parseProtocol(searchParams.get("protocol"));

  const passwordPromptTitle =
    locale === "en-US" ? "Enter VNC Password" : locale === "zh-TW" ? "輸入 VNC 密碼" : "输入 VNC 密码";
  const passwordPromptMessage =
    locale === "en-US"
      ? "This VNC connection needs a password, or the saved password is no longer valid."
      : locale === "zh-TW"
        ? "這個 VNC 連線需要密碼，或目前保存的密碼已失效。"
        : "这个 VNC 连接需要密码，或者当前保存的密码已经失效。";
  const passwordPromptPlaceholder =
    locale === "en-US" ? "Password" : locale === "zh-TW" ? "密碼" : "密码";
  const retryPasswordLabel =
    locale === "en-US" ? "Retry Connection" : locale === "zh-TW" ? "重新連線" : "重新连接";
  const rememberPasswordLabel =
    locale === "en-US"
      ? "Remember password for this connection"
      : locale === "zh-TW"
        ? "記住這個連線的密碼"
        : "记住这个连接的密码";
  const savePasswordFailedMessage =
    locale === "en-US"
      ? "Connected, but saving the VNC password failed."
      : locale === "zh-TW"
        ? "已連線，但保存 VNC 密碼失敗。"
        : "已连接，但保存 VNC 密码失败。";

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

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      openAttemptRef.current += 1;
      openingRef.current = false;
    };
  }, []);

  const closeSessionSilently = useCallback(async (sessionId?: string | null) => {
    if (!sessionId) {
      return;
    }
    await closeDesktopSession(sessionId)
      .then(ensureApiSuccess)
      .catch(() => undefined);
  }, []);

  const releaseSessionInBackground = useCallback((sessionId?: string | null) => {
    if (!sessionId || releasingRef.current) {
      return;
    }
    releasingRef.current = true;
    void closeDesktopSession(sessionId)
      .then(ensureApiSuccess)
      .catch(() => undefined);
  }, []);

  const promptForPassword = useCallback(async () => {
    return new Promise<PasswordPromptResult>((resolve) => {
      setPasswordPrompt({
        value: "",
        remember: passwordStoreOffer,
        allowRemember: passwordStoreOffer,
        resolve,
      });
    });
  }, [
    passwordPromptMessage,
    passwordPromptPlaceholder,
    passwordPromptTitle,
    passwordStoreOffer,
    retryPasswordLabel,
    t,
  ]);

  const persistPassword = useCallback(
    async (password: string) => {
      if (!connectionId || !password.trim()) {
        return;
      }
      try {
        const node = ensureApiValue(await getConnection(connectionId));
        if (node.kind !== "config" || node.protocol !== "vnc") {
          return;
        }
        const draft = configDraftFromNode(node);
        draft.vnc.params.Password = password;
        await updateConnectionConfig(connectionId, draft);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : savePasswordFailedMessage);
      }
    },
    [connectionId, savePasswordFailedMessage],
  );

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
      const attemptId = openAttemptRef.current + 1;
      openAttemptRef.current = attemptId;
      openingRef.current = true;
      setHeaderSnapshot(null);
      setErrorMessage(null);
      setShowPasswordRetry(false);
      try {
        const response = await openDesktopSession({
          connectionId,
          protocol,
          passwordOverride,
        });
        const isCurrentAttempt =
          mountedRef.current && openAttemptRef.current === attemptId;
        if (isApiSuccess(response)) {
          const nextDescriptor = ensureApiValue(response);
          if (!isCurrentAttempt) {
            debugDesktopSession("open-stale-success", {
              sessionId: nextDescriptor.sessionId,
              protocol: nextDescriptor.protocol,
              connectionId: nextDescriptor.connectionId,
            });
            await closeSessionSilently(nextDescriptor.sessionId);
            return null;
          }
          setDescriptor(nextDescriptor);
          debugDesktopSession("open-success", {
            sessionId: nextDescriptor.sessionId,
            protocol: nextDescriptor.protocol,
            connectionId: nextDescriptor.connectionId,
          });
          return nextDescriptor;
        }

        const message = response.msg || `API error ${response.code}`;
        if (!isCurrentAttempt) {
          debugDesktopSession("open-stale-error", {
            code: response.code,
            message,
          });
          return null;
        }
        setErrorMessage(message);
        setShowPasswordRetry(isAuthenticationFailureResponse(response));
        debugDesktopSession("open-error", {
          code: response.code,
          message,
        });
        return null;
      } catch (error) {
        if (!(mountedRef.current && openAttemptRef.current === attemptId)) {
          return null;
        }
        const message = error instanceof Error ? error.message : String(error);
        setErrorMessage(message);
        debugDesktopSession("open-exception", {
          message,
        });
        return null;
      } finally {
        if (openAttemptRef.current === attemptId) {
          openingRef.current = false;
        }
      }
    },
    [closeSessionSilently, connectionId, protocol],
  );

  const retryWithPassword = useCallback(
    async (currentSessionId?: string | null) => {
      if (passwordRetryInFlightRef.current) {
        return;
      }
      passwordRetryInFlightRef.current = true;
      try {
        setShowPasswordRetry(false);
        const { password, remember } = await promptForPassword();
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
        const nextDescriptor = await attemptOpenDesktopSession(password);
        if (nextDescriptor && remember) {
          await persistPassword(password);
        }
      } finally {
        passwordRetryInFlightRef.current = false;
      }
    },
    [attemptOpenDesktopSession, closeWindow, persistPassword, promptForPassword],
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
    releaseSessionInBackground(descriptor?.sessionId);
    await closeWindow();
  }, [closeWindow, confirmCloseDesktopWindow, descriptor?.sessionId, releaseSessionInBackground]);

  const handleDesktopSnapshot = useCallback((snapshot: DesktopSessionSnapshot | null) => {
    if (!snapshot) {
      return;
    }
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
      (requiresPasswordRetry(snapshot) || isAuthenticationFailureMessage(snapshot.lastError))
    ) {
      setErrorMessage(snapshot.lastError ?? null);
      setShowPasswordRetry(true);
    }
  }, []);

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
    void attemptOpenDesktopSession();
  }, [attemptOpenDesktopSession, connectionId, descriptor, errorMessage, protocol]);

  useEffect(() => {
    if (!showPasswordRetry || passwordPrompt || passwordRetryInFlightRef.current) {
      return;
    }
    void retryWithPassword(descriptor?.sessionId);
  }, [descriptor?.sessionId, passwordPrompt, retryWithPassword, showPasswordRetry]);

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

  const passwordPromptDialog = (
    <Dialog
      open={Boolean(passwordPrompt)}
      onOpenChange={(open) => {
        if (open || !passwordPrompt) {
          return;
        }
        passwordPrompt.resolve({ password: null, remember: false });
        setPasswordPrompt(null);
      }}
    >
      <DialogContent showClose={false} className="w-[min(92vw,28rem)] rounded-2xl p-0">
        <div className="p-5">
          <DialogHeader>
            <DialogTitle>{passwordPromptTitle}</DialogTitle>
            <DialogDescription>{passwordPromptMessage}</DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-3">
            <Input
              type="password"
              value={passwordPrompt?.value ?? ""}
              onChange={(event) =>
                setPasswordPrompt((prev) =>
                  prev
                    ? {
                        ...prev,
                        value: event.target.value,
                      }
                    : prev,
                )
              }
              placeholder={passwordPromptPlaceholder}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === "Enter" && passwordPrompt) {
                  event.preventDefault();
                  passwordPrompt.resolve({
                    password: passwordPrompt.value,
                    remember: passwordPrompt.allowRemember && passwordPrompt.remember,
                  });
                  setPasswordPrompt(null);
                  return;
                }
                if (event.key === "Escape" && passwordPrompt) {
                  event.preventDefault();
                  passwordPrompt.resolve({ password: null, remember: false });
                  setPasswordPrompt(null);
                }
              }}
            />
            {passwordPrompt?.allowRemember ? (
              <label className="flex items-center gap-2 text-sm text-[color:var(--theme-text-secondary)]">
                <input
                  type="checkbox"
                  checked={passwordPrompt.remember}
                  onChange={(event) =>
                    setPasswordPrompt((prev) =>
                      prev
                        ? {
                            ...prev,
                            remember: event.target.checked,
                          }
                        : prev,
                    )
                  }
                  className="h-4 w-4 rounded border border-[color:var(--theme-border-primary)]"
                />
                <span>{rememberPasswordLabel}</span>
              </label>
            ) : null}
          </div>
          <DialogFooter className="mt-5">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (!passwordPrompt) {
                  return;
                }
                passwordPrompt.resolve({ password: null, remember: false });
                setPasswordPrompt(null);
              }}
            >
              {t("desktopSession.close")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!passwordPrompt) {
                  return;
                }
                passwordPrompt.resolve({
                  password: passwordPrompt.value,
                  remember: passwordPrompt.allowRemember && passwordPrompt.remember,
                });
                setPasswordPrompt(null);
              }}
            >
              {retryPasswordLabel}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );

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
        {passwordPromptDialog}
      </main>
    ),
    [descriptor, errorMessage, headerSnapshot, passwordPromptDialog, protocol, title],
  );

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
            releaseSessionInBackground(descriptor?.sessionId);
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
      releaseSessionInBackground(descriptor?.sessionId);
    };
    const handlePageHide = () => {
      releaseSessionInBackground(descriptor?.sessionId);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [
    confirmCloseDesktopWindow,
    descriptor?.sessionId,
    releaseSessionInBackground,
  ]);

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
        onSnapshotChange={handleDesktopSnapshot}
        onReconnect={() => reopenDetachedSession()}
        onDisconnect={() => {
          releaseSessionInBackground(descriptor.sessionId);
          return closeWindow();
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
