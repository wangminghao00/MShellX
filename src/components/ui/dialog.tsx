"use client";

import { forwardRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@utils/cn";
import { useConfigStore } from "@stores/config/use-config-store";
import { X } from "lucide-react";

const DIALOG_WINDOW_DRAG_HANDLE_HEIGHT = 56;
const DIALOG_WINDOW_DRAG_INTERACTIVE_SELECTOR = [
  "button",
  "input",
  "textarea",
  "select",
  "a",
  "[role='button']",
  "[role='checkbox']",
  "[contenteditable='true']",
  "[data-no-window-drag]",
].join(",");

async function startCurrentWindowDrag() {
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().startDragging();
  } catch {
    // Ignore in web mode or unsupported runtimes.
  }
}

function shouldStartDialogWindowDrag(event: React.MouseEvent<HTMLDivElement>) {
  if (event.button !== 0) {
    return false;
  }

  const target = event.target as HTMLElement | null;
  if (target?.closest(DIALOG_WINDOW_DRAG_INTERACTIVE_SELECTOR)) {
    return false;
  }

  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY - rect.top <= DIALOG_WINDOW_DRAG_HANDLE_HEIGHT;
}

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay> & {
    disableAnimation?: boolean;
  }
>(({ className, disableAnimation = false, ...props }, ref) => {
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      className={cn(
        "fixed inset-0 z-50 bg-[var(--theme-overlay-bg)]",
        lowPerfMode ? "" : "backdrop-blur-md",
        disableAnimation
          ? ""
          : "transition-opacity duration-150 data-[state=closed]:opacity-0 data-[state=open]:opacity-100",
        className,
      )}
      {...props}
    />
  );
});
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    disableAnimation?: boolean;
    showClose?: boolean;
  }
>(({ className, children, disableAnimation = false, showClose = true, ...props }, ref) => {
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);

  return (
    <DialogPortal>
      <DialogOverlay disableAnimation={disableAnimation} />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          "app-surface-overlay fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 sm:w-full",
          "rounded-xl p-4 sm:p-6",
          "focus:outline-none",
          "max-h-[calc(100vh-2rem)] overflow-y-auto",
          lowPerfMode ? "shadow-[0_10px_24px_rgba(0,0,0,0.18)]" : "",
          disableAnimation
            ? ""
            : "transition-[opacity,transform] duration-150 data-[state=closed]:translate-y-[8px] data-[state=closed]:scale-95 data-[state=closed]:opacity-0 data-[state=open]:translate-y-0 data-[state=open]:scale-100 data-[state=open]:opacity-100",
          className,
        )}
        onMouseDownCapture={(event) => {
          if (!shouldStartDialogWindowDrag(event)) {
            return;
          }
          event.preventDefault();
          void startCurrentWindowDrag();
        }}
        {...props}
      >
        {children}
        {showClose ? (
          <DialogPrimitive.Close
            data-no-window-drag
            className={cn(
              "absolute right-4 top-4 rounded-lg p-1.5",
              "text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]",
              "hover:bg-[color:var(--theme-bg-hover)] active:bg-[color:var(--theme-bg-active)]",
              "transition-colors duration-200",
              "focus:outline-none focus:ring-2 focus:ring-[var(--theme-accent-primary)]/20",
            )}
          >
            <X className="h-4 w-4" />
            <span className="sr-only">关闭</span>
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 text-center sm:text-left", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)}
    {...props}
  />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      "text-lg font-semibold leading-none tracking-tight text-[var(--theme-text-primary)]",
      className,
    )}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-[var(--theme-text-secondary)]", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
