"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Button } from "@components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@components/ui/dialog";
import { Input } from "@components/ui/input";
import { useI18n } from "@hooks/app/use-i18n";

export type AppConfirmOptions = {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
};

export type AppPromptOptions = {
  title?: string;
  message?: string;
  placeholder?: string;
  defaultValue?: string;
  inputType?: "text" | "password";
  trim?: boolean;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
};

type DialogRequest =
  | {
      kind: "confirm";
      options: AppConfirmOptions;
      resolve: (value: boolean) => void;
    }
  | {
      kind: "prompt";
      options: AppPromptOptions;
      resolve: (value: string | null) => void;
    };

type AppDialogContextValue = {
  confirm: (options: AppConfirmOptions) => Promise<boolean>;
  prompt: (options: AppPromptOptions) => Promise<string | null>;
};

const AppDialogContext = createContext<AppDialogContextValue | null>(null);

type DialogState = {
  queue: DialogRequest[];
  promptValue: string;
};

function getPromptValueForRequest(request: DialogRequest | null | undefined) {
  return request?.kind === "prompt" ? request.options.defaultValue ?? "" : "";
}

export function AppDialogProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const [dialogState, setDialogState] = useState<DialogState>({
    queue: [],
    promptValue: "",
  });
  const { queue, promptValue } = dialogState;
  const active = queue[0] ?? null;

  const closeActive = useCallback(() => {
    setDialogState((prev) => {
      const nextQueue = prev.queue.slice(1);
      return {
        queue: nextQueue,
        promptValue: getPromptValueForRequest(nextQueue[0] ?? null),
      };
    });
  }, []);

  const confirm = useCallback((options: AppConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      const request: DialogRequest = { kind: "confirm", options, resolve };
      setDialogState((prev) => ({
        ...prev,
        queue: [...prev.queue, request],
      }));
    });
  }, []);

  const prompt = useCallback((options: AppPromptOptions) => {
    return new Promise<string | null>((resolve) => {
      const request: DialogRequest = { kind: "prompt", options, resolve };
      setDialogState((prev) => {
        const nextQueue = [...prev.queue, request];
        return {
          queue: nextQueue,
          promptValue:
            prev.queue.length === 0 ? getPromptValueForRequest(nextQueue[0]) : prev.promptValue,
        };
      });
    });
  }, []);

  const contextValue = useMemo<AppDialogContextValue>(
    () => ({
      confirm,
      prompt,
    }),
    [confirm, prompt],
  );

  const handleOpenChange = (open: boolean) => {
    if (open || !active) {
      return;
    }

    if (active.kind === "confirm") {
      active.resolve(false);
    } else {
      active.resolve(null);
    }
    closeActive();
  };

  const handleConfirm = () => {
    if (!active) return;
    if (active.kind === "confirm") {
      active.resolve(true);
      closeActive();
      return;
    }
    active.resolve(
      active.options.trim === false ? promptValue : promptValue.trim(),
    );
    closeActive();
  };

  const handleCancel = () => {
    if (!active) return;
    if (active.kind === "confirm") {
      active.resolve(false);
    } else {
      active.resolve(null);
    }
    closeActive();
  };

  const title =
    active?.kind === "confirm"
      ? (active.options.title ?? t("common.confirm"))
      : (active?.options.title ?? t("common.input"));
  const message =
    active?.kind === "confirm"
      ? active.options.message
      : (active?.options.message ?? "");
  const confirmText =
    active?.kind === "confirm"
      ? (active.options.confirmText ?? t("common.confirm"))
      : (active?.options.confirmText ?? t("common.confirm"));
  const cancelText =
    active?.kind === "confirm"
      ? (active.options.cancelText ?? t("common.cancel"))
      : (active?.options.cancelText ?? t("common.cancel"));

  return (
    <AppDialogContext.Provider value={contextValue}>
      {children}
      <Dialog
        open={Boolean(active)}
        onOpenChange={handleOpenChange}
      >
        <DialogContent showClose={false} className="w-[min(92vw,28rem)] rounded-2xl p-0">
          <div className="p-5">
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              {message ? <DialogDescription>{message}</DialogDescription> : null}
            </DialogHeader>
            {active?.kind === "prompt" ? (
              <div className="mt-4">
                <Input
                  type={active.options.inputType ?? "text"}
                  value={promptValue}
                  onChange={(event) =>
                    setDialogState((prev) => ({
                      ...prev,
                      promptValue: event.target.value,
                    }))
                  }
                  placeholder={active.options.placeholder}
                  autoFocus
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      handleConfirm();
                      return;
                    }
                    if (event.key === "Escape") {
                      event.preventDefault();
                      handleCancel();
                    }
                  }}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </div>
            ) : null}
            <DialogFooter className="mt-5">
              <Button type="button" variant="secondary" onClick={handleCancel}>
                {cancelText}
              </Button>
              <Button
                type="button"
                variant={active?.options.destructive ? "destructive" : "default"}
                onClick={handleConfirm}
              >
                {confirmText}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </AppDialogContext.Provider>
  );
}

export function useAppDialog() {
  const value = useContext(AppDialogContext);
  if (!value) {
    throw new Error("useAppDialog must be used inside AppDialogProvider.");
  }
  return value;
}
