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

export type AppPromptWithCheckboxOptions = AppPromptOptions & {
  checkboxLabel: string;
  checkboxDefaultChecked?: boolean;
};

export type AppPromptWithCheckboxResult = {
  value: string;
  checked: boolean;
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
    }
  | {
      kind: "promptWithCheckbox";
      options: AppPromptWithCheckboxOptions;
      resolve: (value: AppPromptWithCheckboxResult | null) => void;
    };

type AppDialogContextValue = {
  confirm: (options: AppConfirmOptions) => Promise<boolean>;
  prompt: (options: AppPromptOptions) => Promise<string | null>;
  promptWithCheckbox: (
    options: AppPromptWithCheckboxOptions,
  ) => Promise<AppPromptWithCheckboxResult | null>;
};

const AppDialogContext = createContext<AppDialogContextValue | null>(null);

type DialogState = {
  queue: DialogRequest[];
  promptValue: string;
  promptCheckboxChecked: boolean;
};

function getPromptValueForRequest(request: DialogRequest | null | undefined) {
  return request?.kind === "prompt" || request?.kind === "promptWithCheckbox"
    ? request.options.defaultValue ?? ""
    : "";
}

function getPromptCheckboxForRequest(request: DialogRequest | null | undefined) {
  return request?.kind === "promptWithCheckbox"
    ? request.options.checkboxDefaultChecked === true
    : false;
}

export function AppDialogProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const [dialogState, setDialogState] = useState<DialogState>({
    queue: [],
    promptValue: "",
    promptCheckboxChecked: false,
  });
  const { queue, promptValue, promptCheckboxChecked } = dialogState;
  const active = queue[0] ?? null;

  const closeActive = useCallback(() => {
    setDialogState((prev) => {
      const nextQueue = prev.queue.slice(1);
      return {
        queue: nextQueue,
        promptValue: getPromptValueForRequest(nextQueue[0] ?? null),
        promptCheckboxChecked: getPromptCheckboxForRequest(nextQueue[0] ?? null),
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
          promptCheckboxChecked:
            prev.queue.length === 0
              ? getPromptCheckboxForRequest(nextQueue[0])
              : prev.promptCheckboxChecked,
        };
      });
    });
  }, []);

  const promptWithCheckbox = useCallback((options: AppPromptWithCheckboxOptions) => {
    return new Promise<AppPromptWithCheckboxResult | null>((resolve) => {
      const request: DialogRequest = {
        kind: "promptWithCheckbox",
        options,
        resolve,
      };
      setDialogState((prev) => {
        const nextQueue = [...prev.queue, request];
        return {
          queue: nextQueue,
          promptValue:
            prev.queue.length === 0 ? getPromptValueForRequest(nextQueue[0]) : prev.promptValue,
          promptCheckboxChecked:
            prev.queue.length === 0
              ? getPromptCheckboxForRequest(nextQueue[0])
              : prev.promptCheckboxChecked,
        };
      });
    });
  }, []);

  const contextValue = useMemo<AppDialogContextValue>(
    () => ({
      confirm,
      prompt,
      promptWithCheckbox,
    }),
    [confirm, prompt, promptWithCheckbox],
  );

  const handleOpenChange = (open: boolean) => {
    if (open || !active) {
      return;
    }

    if (active.kind === "confirm") {
      active.resolve(false);
    } else if (active.kind === "prompt") {
      active.resolve(null);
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
    if (active.kind === "prompt") {
      active.resolve(
        active.options.trim === false ? promptValue : promptValue.trim(),
      );
      closeActive();
      return;
    }
    active.resolve({
      value: active.options.trim === false ? promptValue : promptValue.trim(),
      checked: promptCheckboxChecked,
    });
    closeActive();
  };

  const handleCancel = () => {
    if (!active) return;
    if (active.kind === "confirm") {
      active.resolve(false);
    } else if (active.kind === "prompt") {
      active.resolve(null);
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
  const centerPromptWithCheckbox = active?.kind === "promptWithCheckbox";

  return (
    <AppDialogContext.Provider value={contextValue}>
      {children}
      <Dialog
        open={Boolean(active)}
        onOpenChange={handleOpenChange}
      >
        <DialogContent showClose={false} className="w-[min(92vw,28rem)] rounded-2xl p-0">
          <div className="p-5">
            <DialogHeader className={centerPromptWithCheckbox ? "text-center sm:text-center" : ""}>
              <DialogTitle>{title}</DialogTitle>
              {message ? <DialogDescription>{message}</DialogDescription> : null}
            </DialogHeader>
            {active?.kind === "prompt" || active?.kind === "promptWithCheckbox" ? (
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
                {active.kind === "promptWithCheckbox" ? (
                  <label className="mt-3 flex items-center gap-2 text-sm text-[color:var(--theme-text-secondary)]">
                    <input
                      type="checkbox"
                      checked={promptCheckboxChecked}
                      onChange={(event) =>
                        setDialogState((prev) => ({
                          ...prev,
                          promptCheckboxChecked: event.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border border-[color:var(--theme-border-primary)]"
                    />
                    <span>{active.options.checkboxLabel}</span>
                  </label>
                ) : null}
              </div>
            ) : null}
            <DialogFooter
              className={centerPromptWithCheckbox ? "mt-5 justify-center sm:justify-center" : "mt-5"}
            >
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
