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

interface TaskEditorDialogProps {
  open: boolean;
  editing: boolean;
  isEnglish: boolean;
  draft: TaskDraft;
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
  isEnglish,
  draft,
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
  const labels = {
    newTask: isEnglish ? "New Task" : "新增任务",
    editTask: isEnglish ? "Edit Task" : "编辑任务",
    scriptFlowHint: isEnglish
      ? "Each step picks a script and an optional condition based on previous step result."
      : "每一步选择一个脚本，并可基于前一步结果设置执行条件。",
    taskName: isEnglish ? "Task Name" : "任务名称",
    taskNamePlaceholder: isEnglish ? "e.g. nightly-maintenance" : "例如：nightly-maintenance",
    connection: isEnglish ? "Target Connection" : "目标连接",
    schedule: isEnglish ? "Cron Expression" : "Cron 表达式",
    scheduleHint: isEnglish ? "Example: 0 */2 * * * (every 2 hours)" : "示例：0 */2 * * *（每 2 小时）",
    enabled: isEnglish ? "Enable Task" : "启用任务",
    scriptFlow: isEnglish ? "Script Execution Flow" : "脚本执行流程",
    stepScript: isEnglish ? "Script" : "脚本",
    stepCondition: isEnglish ? "Condition" : "条件",
    addStep: isEnglish ? "Add Step" : "添加步骤",
    removeStep: isEnglish ? "Remove Step" : "删除步骤",
    moveUp: isEnglish ? "Move Up" : "上移",
    moveDown: isEnglish ? "Move Down" : "下移",
    conditionAlways: isEnglish ? "Always" : "总是执行",
    conditionSuccess: isEnglish ? "If Previous Success" : "前一步成功时执行",
    conditionFailure: isEnglish ? "If Previous Failed" : "前一步失败时执行",
    firstConditionFixed: isEnglish ? "First step is always executed." : "第一步默认总是执行。",
    saveCreate: isEnglish ? "Create Task" : "创建任务",
    saveUpdate: isEnglish ? "Save Changes" : "保存修改",
    cancel: isEnglish ? "Cancel" : "取消",
  };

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
                    <option key={connection.id} value={connection.id}>
                      {connection.name} ({connection.protocol.toUpperCase()} {connection.host}:{connection.port})
                    </option>
                  ))}
                </select>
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
