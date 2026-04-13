"use client";

import type { MouseEventHandler } from "react";
import { cn } from "@utils/cn";

export interface SwitchProps {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  className?: string;
  disableAnimation?: boolean;
}

export function Switch({
  checked = false,
  onCheckedChange,
  onClick,
  disabled = false,
  className,
  disableAnimation = false,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          onCheckedChange?.(!checked);
        }
      }}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent",
        checked
          ? "bg-[color:var(--theme-accent-primary)]"
          : "bg-[color:var(--theme-bg-tertiary)]",
        disabled ? "cursor-not-allowed opacity-50" : "",
        disableAnimation
          ? "transition-colors"
          : "transition-[background-color,transform] duration-150 motion-safe:hover:scale-[1.04] motion-safe:active:scale-[0.96]",
        className,
      )}
    >
      <span
        className={cn(
          "pointer-events-none inline-block h-5 w-5 rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-[color:var(--theme-bg-primary)] shadow-lg",
          checked ? "translate-x-[20px]" : "translate-x-[2px]",
          disableAnimation
            ? "transition-transform"
            : "transition-transform duration-150 ease-out",
        )}
      />
    </button>
  );
}
