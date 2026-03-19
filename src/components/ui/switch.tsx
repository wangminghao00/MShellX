"use client";

import { motion } from "framer-motion";
import { cn } from "@utils/cn";

export interface SwitchProps {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Switch({
  checked = false,
  onCheckedChange,
  disabled = false,
  className,
}: SwitchProps) {
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
        checked
          ? "bg-[color:var(--theme-accent-primary)]"
          : "bg-[color:var(--theme-bg-tertiary)]",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
      whileHover={!disabled ? { scale: 1.05 } : {}}
      whileTap={!disabled ? { scale: 0.95 } : {}}
    >
      <motion.span
        className="pointer-events-none inline-block h-5 w-5 transform rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-[color:var(--theme-bg-primary)] shadow-lg"
        animate={{
          x: checked ? 20 : 2,
        }}
        transition={{
          type: "spring",
          stiffness: 500,
          damping: 40,
        }}
      />
    </motion.button>
  );
}
