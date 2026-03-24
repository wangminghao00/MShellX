"use client";

import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { cn } from "@utils/cn";
import type {
  ConnectionOption,
  ScriptOption,
  TaskCondition,
  TaskDraft,
  TaskStep,
} from "@models/tasks/task-model";
import type { TaskPageLabels } from "@models/tasks/task-page-labels";

interface TaskEditorDialogProps {
  open: boolean;
  editing: boolean;
  labels: Pick<
    TaskPageLabels,
    | "newTask"
    | "editTask"
    | "scriptFlowHint"
    | "taskName"
    | "taskNamePlaceholder"
    | "connection"
    | "schedule"
    | "scheduleHint"
    | "enabled"
    | "scriptFlow"
    | "stepScript"
    | "stepCondition"
    | "addStep"
    | "removeStep"
    | "moveUp"
    | "moveDown"
    | "conditionAlways"
    | "conditionSuccess"
    | "conditionFailure"
    | "firstConditionFixed"
    | "saveCreate"
    | "saveUpdate"
    | "cancel"
    | "validateSchedulableConnection"
  >;
  draft: TaskDraft;
  scheduleFeedback?: {
    tone: "info" | "error";
    message: string;
  } | null;
  connections: ConnectionOption[];
  scripts: ScriptOption[];
  onOpenChange: (open: boolean) => void;
  onDraftChange: (updater: (prev: TaskDraft) => TaskDraft) => void;
  onAddStep: () => void;
  onMoveStep: (index: number, direction: -1 | 1) => void;
  onRemoveStep: (stepId: string) => void;
  onUpdateStep: (stepId: string, patch: Partial<TaskStep>) => void;
  onSave: () => void;
}

const CONDITION_OPTIONS: TaskCondition[] = ["always", "onSuccess", "onFailure"];

export function TaskEditorDialog({
  open,
  editing,
  labels,
  draft,
  scheduleFeedback,
  connections,
  scripts,
  onOpenChange,
  onDraftChange,
  onAddStep,
  onMoveStep,
  onRemoveStep,
  onUpdateStep,
  onSave,
}: TaskEditorDialogProps) {
  const selectedConnection =
    connections.find((connection) => connection.id === draft.connectionId) ?? null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-surface-overlay app-tech-panel w-[min(74rem,96vw)] max-w-none overflow-hidden border border-[color:var(--theme-border)] p-0 text-[color:var(--theme-text-primary)]">
        <div className="flex items-center justify-between border-b border-[color:var(--theme-border)] px-5 py-4">
          <div>
            <DialogTitle className="text-base font-semibold">
              {editing ? labels.editTask : labels.newTask}
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
              {labels.scriptFlowHint}
            </DialogDescription>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] text-[color:var(--theme-text-primary)] transition-colors hover:bg-[color:var(--theme-bg-tertiary)]"
            aria-label={labels.cancel}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[74vh] overflow-auto p-5">
          <div className="grid gap-4 lg:grid-cols-[1fr_1.25fr]">
            <div className="space-y-4">
              <label className="space-y-1.5">
                <span className="text-xs text-[color:var(--theme-text-secondary)]">{labels.taskName}</span>
                <input
                  value={draft.name}
                  onChange={(event) => onDraftChange((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder={labels.taskNamePlaceholder}
                  className={cn(
                    "h-10 w-full rounded-lg border px-3 text-sm outline-none transition-all",
                    "border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)]",
                    "text-[color:var(--theme-text-tertiary)]",
                    "focus:border-[color:var(--theme-accent-primary)]"
                  )}
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs text-[color:var(--theme-text-secondary)]">{labels.connection}</span>
                <select
                  value={draft.connectionId}
                  onChange={(event) =>
                    onDraftChange((prev) => ({ ...prev, connectionId: event.target.value }))
                  }
                  className={cn(
                    "h-10 w-full rounded-lg border px-3 text-sm outline-none transition-all",
                    "border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] text-[color:var(--theme-text-primary)]",
                    "focus:border-[color:var(--theme-accent-primary)]"
                  )}
                >
                  {connections.map((connection) => (
                    <option
                      key={connection.id}
                      value={connection.id}
                      disabled={!connection.schedulable && connection.id !== draft.connectionId}
                    >
                      {connection.name} ({connection.protocol.toUpperCase()} {connection.host}:{connection.port})
                    </option>
                  ))}
                </select>
                {selectedConnection && !selectedConnection.schedulable ? (
                  <p className="text-xs text-[color:var(--theme-warning)]">
                    {labels.validateSchedulableConnection}
                  </p>
                ) : null}
              </label>

              <label className="space-y-1.5">
                <span className="text-xs text-[color:var(--theme-text-secondary)]">{labels.schedule}</span>
                <input
                  value={draft.cronExpression}
                  onChange={(event) =>
                    onDraftChange((prev) => ({ ...prev, cronExpression: event.target.value }))
                  }
                  placeholder="0 * * * *"
                  className={cn(
                    "h-10 w-full rounded-lg border px-3 text-sm font-mono outline-none transition-all",
                    "border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)]",
                    "text-[color:var(--theme-text-tertiary)]",
                    "focus:border-[color:var(--theme-accent-primary)]"
                  )}
                />
                <p className="text-xs text-[color:var(--theme-text-secondary)]">{labels.scheduleHint}</p>
                {scheduleFeedback ? (
                  <p
                    className={cn(
                      "text-xs",
                      scheduleFeedback.tone === "error"
                        ? "text-[color:var(--theme-error)]"
                        : "text-[color:var(--theme-accent-primary)]",
                    )}
                  >
                    {scheduleFeedback.message}
                  </p>
                ) : null}
              </label>

              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(event) =>
                    onDraftChange((prev) => ({ ...prev, enabled: event.target.checked }))
                  }
                  className="h-4 w-4 rounded border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)]"
                />
                <span className="text-sm">{labels.enabled}</span>
              </label>
            </div>

            <div className="app-surface-card app-tech-panel rounded-xl border border-[color:var(--theme-border)] p-3">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">{labels.scriptFlow}</h3>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onAddStep}
                  className="h-8 border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] px-2 text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-bg-tertiary)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {labels.addStep}
                </Button>
              </div>

              <div className="space-y-2">
                {draft.steps.map((step, index) => (
                  <div
                    key={step.id}
                    className="app-tech-row rounded-lg border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] p-2"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="rounded bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)] px-2 py-0.5 text-xs text-[color:var(--theme-accent-primary)]">
                        #{index + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onMoveStep(index, -1)}
                          disabled={index === 0}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[color:var(--theme-border)] text-[color:var(--theme-text-primary)] transition-colors hover:bg-[color:var(--theme-bg-tertiary)] disabled:cursor-not-allowed disabled:opacity-45"
                          aria-label={labels.moveUp}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveStep(index, 1)}
                          disabled={index === draft.steps.length - 1}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[color:var(--theme-border)] text-[color:var(--theme-text-primary)] transition-colors hover:bg-[color:var(--theme-bg-tertiary)] disabled:cursor-not-allowed disabled:opacity-45"
                          aria-label={labels.moveDown}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveStep(step.id)}
                          disabled={draft.steps.length <= 1}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] text-[color:var(--theme-error)] transition-colors hover:bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] disabled:cursor-not-allowed disabled:opacity-45"
                          aria-label={labels.removeStep}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="space-y-1">
                        <span className="text-xs text-[color:var(--theme-text-secondary)]">{labels.stepScript}</span>
                        <select
                          value={step.scriptId}
                          onChange={(event) => onUpdateStep(step.id, { scriptId: event.target.value })}
                          className={cn(
                            "h-9 w-full rounded-md border px-2 text-sm outline-none transition-all",
                            "border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)]",
                            "text-[color:var(--theme-text-primary)] focus:border-[color:var(--theme-accent-primary)]"
                          )}
                        >
                          {scripts.map((script) => (
                            <option key={script.id} value={script.id}>
                              {script.name} ({script.commandsCount})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-xs text-[color:var(--theme-text-secondary)]">{labels.stepCondition}</span>
                        <select
                          value={index === 0 ? "always" : step.condition}
                          disabled={index === 0}
                          onChange={(event) =>
                            onUpdateStep(step.id, { condition: event.target.value as TaskCondition })
                          }
                          className={cn(
                            "h-9 w-full rounded-md border px-2 text-sm outline-none transition-all",
                            "border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)]",
                            "text-[color:var(--theme-text-primary)] focus:border-[color:var(--theme-accent-primary)]",
                            "disabled:opacity-60"
                          )}
                        >
                          {CONDITION_OPTIONS.map((condition) => (
                            <option key={condition} value={condition}>
                              {condition === "always"
                                ? labels.conditionAlways
                                : condition === "onSuccess"
                                  ? labels.conditionSuccess
                                  : labels.conditionFailure}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-2 text-xs text-[color:var(--theme-text-secondary)]">{labels.firstConditionFixed}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[color:var(--theme-border)] px-5 py-4">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-bg-tertiary)]"
          >
            {labels.cancel}
          </Button>
          <Button
            size="sm"
            onClick={onSave}
          >
            {editing ? labels.saveUpdate : labels.saveCreate}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
