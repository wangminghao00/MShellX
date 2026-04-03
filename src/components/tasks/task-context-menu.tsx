"use client";

import { useEffect, useMemo, useRef, type ComponentType } from "react";
import { Edit3, Play, Power, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useTransition } from "@hooks/app/use-animation-config";
import { cn } from "@utils/cn";
import type { TaskRecord } from "@models/tasks/task-model";

type TaskContextMenuLabels = {
  runNow: string;
  editTask: string;
  enableAction: string;
  disableAction: string;
  deleteTask: string;
  validateSchedulableConnection: string;
};

type TaskContextMenuAction = "runNow" | "edit" | "toggleEnabled" | "delete";

type TaskContextMenuProps = {
  open: boolean;
  x: number;
  y: number;
  task: TaskRecord | null;
  schedulable: boolean;
  labels: TaskContextMenuLabels;
  onClose: () => void;
  onRunTask: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onToggleTaskEnabled: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
};

type ActionItem = {
  id: TaskContextMenuAction;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  title?: string;
  icon: ComponentType<{ className?: string }>;
};

export function TaskContextMenu({
  open,
  x,
  y,
  task,
  schedulable,
  labels,
  onClose,
  onRunTask,
  onEditTask,
  onToggleTaskEnabled,
  onDeleteTask,
}: TaskContextMenuProps) {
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

  const items = useMemo<ActionItem[]>(() => {
    if (!task) {
      return [];
    }

    const runDisabled = !schedulable;
    const enableDisabled = !task.enabled && !schedulable;

    return [
      {
        id: "runNow",
        label: labels.runNow,
        icon: Play,
        disabled: runDisabled,
        title: runDisabled ? labels.validateSchedulableConnection : undefined,
      },
      {
        id: "edit",
        label: labels.editTask,
        icon: Edit3,
      },
      {
        id: "toggleEnabled",
        label: task.enabled ? labels.disableAction : labels.enableAction,
        icon: Power,
        disabled: enableDisabled,
        title: enableDisabled ? labels.validateSchedulableConnection : undefined,
      },
      {
        id: "delete",
        label: labels.deleteTask,
        icon: Trash2,
        danger: true,
      },
    ];
  }, [labels, schedulable, task]);

  const menuWidth = 220;
  const viewportWidth = typeof window !== "undefined" ? window.innerWidth : menuWidth;
  const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 240;
  const estimatedHeight = Math.max(48, items.length * 40 + 16);
  const left = Math.max(8, Math.min(x, viewportWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(y, viewportHeight - estimatedHeight - 8));

  return (
    <AnimatePresence>
      {open && task ? (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, scale: 0.95, y: -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -8 }}
          transition={transition}
          className="fixed z-[90] w-[220px] overflow-hidden rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,var(--theme-bg-secondary)_8%)] p-1.5 shadow-[var(--app-panel-shadow)]"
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
                disabled={item.disabled}
                title={item.title}
                onClick={() => {
                  if (item.disabled) {
                    return;
                  }
                  if (item.id === "runNow") {
                    onRunTask(task);
                  } else if (item.id === "edit") {
                    onEditTask(task);
                  } else if (item.id === "toggleEnabled") {
                    onToggleTaskEnabled(task);
                  } else if (item.id === "delete") {
                    onDeleteTask(task);
                  }
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                  "text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-bg-hover)]",
                  item.danger
                    ? "text-[color:var(--theme-error)] hover:bg-[color:color-mix(in_srgb,var(--theme-error)_12%,transparent)]"
                    : "",
                  item.disabled ? "cursor-not-allowed opacity-45 hover:bg-transparent" : "",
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
