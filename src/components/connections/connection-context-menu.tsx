"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  ClipboardCopy,
  ClipboardPaste,
  FolderPlus,
  PencilLine,
  Plus,
  Trash2,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useI18n } from "@hooks/app/use-i18n";
import { cn } from "@utils/cn";
import { useTransition } from "@hooks/app/use-animation-config";
import { isConfigNode, isFolderNode } from "@models/connections/connection-tree";
import type { ConnectionContextAction, ConnectionNode } from "@models/connections/connection-types";

interface ConnectionContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  node: ConnectionNode | null;
  hasClipboard: boolean;
  onClose: () => void;
  onAction: (action: ConnectionContextAction) => void;
}

type ActionItem = {
  id: ConnectionContextAction;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  icon: React.ComponentType<{ className?: string }>;
};

export function ConnectionContextMenu({
  open,
  x,
  y,
  node,
  hasClipboard,
  onClose,
  onAction,
}: ConnectionContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { t } = useI18n();
  const transition = useTransition();

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (!menuRef.current) return;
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

  const labels = useMemo(
    () => ({
      addNode: t("connectionPage.contextAddNode"),
      addConfig: t("connectionPage.contextAddConfig"),
      edit: t("connectionPage.contextEdit"),
      remove: t("connectionPage.contextDelete"),
      copy: t("connectionPage.contextCopy"),
      paste: t("connectionPage.contextPaste"),
      noTarget: t("connectionPage.contextNoTarget"),
    }),
    [t]
  );

  const items = useMemo<ActionItem[]>(() => {
    if (!node) {
      return [
        { id: "addNode", label: labels.addNode, icon: FolderPlus },
        { id: "addConfig", label: labels.addConfig, icon: Plus },
        { id: "pasteConfig", label: labels.paste, icon: ClipboardPaste, disabled: !hasClipboard },
      ];
    }
    if (isFolderNode(node)) {
      return [
        { id: "addNode", label: labels.addNode, icon: FolderPlus },
        { id: "addConfig", label: labels.addConfig, icon: Plus },
        { id: "pasteConfig", label: labels.paste, icon: ClipboardPaste, disabled: !hasClipboard },
        { id: "edit", label: labels.edit, icon: PencilLine },
        { id: "delete", label: labels.remove, icon: Trash2, danger: true },
      ];
    }
    if (isConfigNode(node)) {
      return [
        { id: "addNode", label: labels.addNode, icon: FolderPlus },
        { id: "addConfig", label: labels.addConfig, icon: Plus },
        { id: "pasteConfig", label: labels.paste, icon: ClipboardPaste, disabled: !hasClipboard },
        { id: "copyConfig", label: labels.copy, icon: ClipboardCopy },
        { id: "edit", label: labels.edit, icon: PencilLine },
        { id: "delete", label: labels.remove, icon: Trash2, danger: true },
      ];
    }
    return [];
  }, [hasClipboard, labels, node]);

  const menuWidth = 220;
  const viewportWidth = typeof window !== "undefined" ? window.innerWidth : menuWidth;
  const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 300;
  const estimatedHeight = Math.max(48, items.length * 36 + 14);
  const left = Math.max(8, Math.min(x, viewportWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(y, viewportHeight - estimatedHeight - 8));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, scale: 0.95, y: -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -8 }}
          transition={transition}
          className="app-surface-floating fixed z-[90] w-[220px] overflow-hidden rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,var(--theme-bg-secondary)_8%)] p-1.5 shadow-[var(--app-panel-shadow)]"
          style={{ left, top }}
        >
          {items.length === 0 && (
            <div className="px-3 py-2 text-xs text-[color:var(--theme-text-tertiary)]">{labels.noTarget}</div>
          )}
          {items.map((item, index) => {
            const Icon = item.icon;
            return (
              <motion.button
                key={item.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...transition, delay: index * 0.03 }}
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  if (item.disabled) return;
                  onAction(item.id);
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                  "text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-bg-hover)]",
                  item.danger ? "text-[var(--theme-error)] hover:bg-[var(--theme-error)]/10" : "",
                  item.disabled ? "cursor-not-allowed opacity-45 hover:bg-transparent" : ""
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </motion.button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
