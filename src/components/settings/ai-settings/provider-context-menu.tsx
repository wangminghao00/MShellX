"use client";

import { useEffect, useMemo, useRef } from "react";
import { Edit3, Eye, Power, Trash2, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useTransition } from "@hooks/app/use-animation-config";
import { cn } from "@utils/cn";
import type { ProviderProfile } from "@services/api/ai";

type ProviderContextMenuAction = "edit" | "detail" | "toggleEnabled" | "delete";

type ProviderContextMenuProps = {
  open: boolean;
  x: number;
  y: number;
  provider: ProviderProfile | null;
  labels: {
    edit: string;
    detail: string;
    enable: string;
    disable: string;
    delete: string;
  };
  onClose: () => void;
  onAction: (action: ProviderContextMenuAction, provider: ProviderProfile) => void;
};

type ContextMenuItem = {
  id: ProviderContextMenuAction;
  label: string;
  icon: LucideIcon;
  danger?: boolean;
};

export function AIProviderContextMenu({
  open,
  x,
  y,
  provider,
  labels,
  onClose,
  onAction,
}: ProviderContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const transition = useTransition();

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (!menuRef.current) {
        return;
      }
      if (!menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("contextmenu", handleClickOutside);
    window.addEventListener("keydown", handleEscape);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("contextmenu", handleClickOutside);
      window.removeEventListener("keydown", handleEscape);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose, open]);

  const items = useMemo<ContextMenuItem[]>(
    () =>
      provider
        ? [
            { id: "edit", label: labels.edit, icon: Edit3 },
            { id: "detail", label: labels.detail, icon: Eye },
            {
              id: "toggleEnabled",
              label: provider.enabled ? labels.disable : labels.enable,
              icon: Power,
            },
            { id: "delete", label: labels.delete, icon: Trash2, danger: true },
          ]
        : [],
    [labels, provider],
  );

  const menuWidth = 180;
  const viewportWidth = typeof window !== "undefined" ? window.innerWidth : menuWidth;
  const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 180;
  const estimatedHeight = items.length * 40 + 16;
  const left = Math.max(8, Math.min(x, viewportWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(y, viewportHeight - estimatedHeight - 8));

  return (
    <AnimatePresence>
      {open && provider ? (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, scale: 0.95, y: -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -8 }}
          transition={transition}
          className="fixed z-[90] w-[180px] overflow-hidden rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,var(--theme-bg-secondary)_8%)] p-1.5 shadow-[var(--app-panel-shadow)]"
          style={{ left, top }}
          onContextMenu={(event) => event.preventDefault()}
        >
          {items.map((item, index) => {
            const Icon = item.icon;
            return (
              <motion.button
                key={item.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...transition, delay: index * 0.03 }}
                type="button"
                onClick={() => {
                  onAction(item.id, provider);
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                  "text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-bg-hover)]",
                  item.danger
                    ? "text-[color:var(--theme-error)] hover:bg-[color:color-mix(in_srgb,var(--theme-error)_12%,transparent)]"
                    : "",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </motion.button>
            );
          })}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
