"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { Switch } from "@components/ui/switch";
import { cn } from "@utils/cn";
import type {
  ConnectionOption,
  ScriptOption,
  TaskCondition,
  TaskDraft,
  TaskScheduleKind,
  TaskStep,
} from "@models/tasks/task-model";
import type { TaskPageLabels } from "@models/tasks/task-page-labels";

type TaskEditorLabels = Pick<
  TaskPageLabels,
  | "newTask"
  | "editTask"
  | "scriptFlowHint"
  | "taskName"
  | "taskNamePlaceholder"
  | "connection"
  | "schedule"
  | "scheduleHint"
  | "scheduleMode"
  | "scheduleModeMinutes"
  | "scheduleModeHours"
  | "scheduleModeDaily"
  | "scheduleInterval"
  | "scheduleMinuteOfHour"
  | "scheduleTime"
  | "scheduleSummaryMinutes"
  | "scheduleSummaryHours"
  | "scheduleSummaryDaily"
  | "maxRetries"
  | "retryDelaySeconds"
  | "enabled"
  | "statusOn"
  | "statusOff"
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

interface TaskEditorDialogProps {
  open: boolean;
  editing: boolean;
  labels: TaskEditorLabels;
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

function formatClockPart(value: number) {
  return String(value).padStart(2, "0");
}

function formatScheduleTimeValue(hour: number, minute: number) {
  return `${formatClockPart(hour)}:${formatClockPart(minute)}`;
}

function parseScheduleTimeValue(value: string) {
  const [hourRaw = "0", minuteRaw = "0"] = value.split(":");
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  return {
    hour: Number.isFinite(hour) ? Math.max(0, Math.min(23, Math.round(hour))) : 0,
    minute: Number.isFinite(minute) ? Math.max(0, Math.min(59, Math.round(minute))) : 0,
  };
}

function createScheduleForKind(kind: TaskScheduleKind, draft: TaskDraft) {
  if (kind === "minutes") {
    return {
      kind,
      every: draft.schedule.kind === "minutes" ? draft.schedule.every : 15,
      hour: 0,
      minute: 0,
    };
  }

  if (kind === "hours") {
    return {
      kind,
      every: draft.schedule.kind === "hours" ? draft.schedule.every : 1,
      hour: 0,
      minute: draft.schedule.minute,
    };
  }

  return {
    kind,
    every: 1,
    hour: draft.schedule.kind === "daily" ? draft.schedule.hour : 9,
    minute: draft.schedule.minute,
  };
}

function getScheduleSummary(labels: TaskEditorLabels, draft: TaskDraft) {
  if (draft.schedule.kind === "minutes") {
    return labels.scheduleSummaryMinutes(draft.schedule.every);
  }

  if (draft.schedule.kind === "hours") {
    return labels.scheduleSummaryHours(
      draft.schedule.every,
      formatClockPart(draft.schedule.minute),
    );
  }

  return labels.scheduleSummaryDaily(
    formatScheduleTimeValue(draft.schedule.hour, draft.schedule.minute),
  );
}

function SelectField({
  value,
  onChange,
  children,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "h-11 w-full rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_82%,transparent)] px-4 text-sm text-[color:var(--theme-text-primary)] outline-none transition-all",
        "focus:border-[color:var(--theme-accent-primary)] focus:ring-1 focus:ring-[color:var(--app-focus-ring-strong)]",
        "disabled:cursor-not-allowed disabled:opacity-60",
      )}
    >
      {children}
    </select>
  );
}

function FieldBlock({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <label className="space-y-2">
      <div>
        <div className="text-xs font-medium text-[color:var(--theme-text-secondary)]">
          {label}
        </div>
        {description ? (
          <div className="mt-1 text-[11px] leading-5 text-[color:var(--theme-text-tertiary)]">
            {description}
          </div>
        ) : null}
      </div>
      {children}
    </label>
  );
}

function StepActionButton({
  children,
  disabled = false,
  destructive = false,
  onClick,
  title,
}: {
  children: ReactNode;
  disabled?: boolean;
  destructive?: boolean;
  onClick: () => void;
  title: string;
}) {
  return (
    <Button
      size="sm"
      variant="outline"
      className={cn(
        "h-9 w-9 rounded-2xl px-0",
        destructive
          ? "border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] text-[color:var(--theme-error)] hover:bg-[color:color-mix(in_srgb,var(--theme-error)_12%,var(--theme-bg-secondary)_88%)] hover:text-[color:var(--theme-error)]"
          : "border-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_44%,transparent)]",
      )}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {children}
    </Button>
  );
}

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
      <DialogContent
        showClose={false}
        className="app-surface-overlay flex h-[min(720px,calc(100dvh-3.5rem))] max-h-[calc(100dvh-3.5rem)] !w-[calc(100%-2.5rem)] !max-w-[1080px] flex-col overflow-hidden rounded-[24px] border border-[color:var(--theme-border-primary)] p-0 text-[var(--theme-text-primary)] sm:h-[min(720px,calc(100dvh-5rem))] sm:max-h-[calc(100dvh-5rem)] sm:!w-[calc(100%-5rem)] xl:h-[min(680px,calc(100dvh-6rem))] xl:max-h-[calc(100dvh-6rem)]"
        style={{
          boxShadow:
            "0 18px 40px color-mix(in srgb, var(--theme-shadow-color) 14%, transparent)",
        }}
      >
        <div className="sr-only">
          <DialogTitle>{editing ? labels.editTask : labels.newTask}</DialogTitle>
          <DialogDescription>{labels.scriptFlowHint}</DialogDescription>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden px-3 pb-1 pt-3 sm:px-4 sm:pb-1 sm:pt-4">
          <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[minmax(360px,392px)_minmax(0,1fr)]">
            <aside className="flex min-h-[18rem] min-w-0 flex-col overflow-hidden rounded-[22px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_68%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_66%,transparent)] shadow-[0_8px_18px_color-mix(in_srgb,var(--theme-shadow-color)_6%,transparent)] backdrop-blur-[8px] lg:min-h-0">
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pr-3 [scrollbar-gutter:stable]">
                <div className="space-y-5">
                  <div className="space-y-3">
                    <FieldBlock label={labels.taskName}>
                      <Input
                        value={draft.name}
                        onChange={(event) =>
                          onDraftChange((prev) => ({ ...prev, name: event.target.value }))
                        }
                        placeholder={labels.taskNamePlaceholder}
                        className="h-11 rounded-2xl"
                      />
                    </FieldBlock>

                    <FieldBlock label={labels.connection}>
                      <SelectField
                        value={draft.connectionId}
                        onChange={(value) =>
                          onDraftChange((prev) => ({ ...prev, connectionId: value }))
                        }
                      >
                        {connections.map((connection) => (
                          <option
                            key={connection.id}
                            value={connection.id}
                            disabled={
                              !connection.schedulable && connection.id !== draft.connectionId
                            }
                          >
                            {connection.name} ({connection.protocol.toUpperCase()} {connection.host}
                            :{connection.port})
                          </option>
                        ))}
                      </SelectField>
                    </FieldBlock>
                  </div>

                  <div className="space-y-3 border-t border-[color:color-mix(in_srgb,var(--theme-border-primary)_56%,transparent)] pt-4">
                    <div>
                      <div className="text-xs font-medium text-[color:var(--theme-text-secondary)]">
                        {labels.schedule}
                      </div>
                      <div className="mt-1 text-[11px] leading-5 text-[color:var(--theme-text-tertiary)]">
                        {labels.scheduleHint}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <FieldBlock label={labels.scheduleMode}>
                        <SelectField
                          value={draft.schedule.kind}
                          onChange={(value) =>
                            onDraftChange((prev) => ({
                              ...prev,
                              schedule: createScheduleForKind(
                                value as TaskScheduleKind,
                                prev,
                              ),
                            }))
                          }
                        >
                          <option value="minutes">{labels.scheduleModeMinutes}</option>
                          <option value="hours">{labels.scheduleModeHours}</option>
                          <option value="daily">{labels.scheduleModeDaily}</option>
                        </SelectField>
                      </FieldBlock>

                      {draft.schedule.kind === "daily" ? (
                        <FieldBlock label={labels.scheduleTime}>
                          <Input
                            type="time"
                            value={formatScheduleTimeValue(
                              draft.schedule.hour,
                              draft.schedule.minute,
                            )}
                            onChange={(event) =>
                              onDraftChange((prev) => ({
                                ...prev,
                                schedule: {
                                  ...prev.schedule,
                                  ...parseScheduleTimeValue(event.target.value),
                                },
                              }))
                            }
                            className="h-11 rounded-2xl"
                          />
                        </FieldBlock>
                      ) : (
                        <FieldBlock label={labels.scheduleInterval}>
                          <Input
                            type="number"
                            min={1}
                            max={draft.schedule.kind === "minutes" ? 59 : 23}
                            step={1}
                            value={draft.schedule.every}
                            onChange={(event) =>
                              onDraftChange((prev) => ({
                                ...prev,
                                schedule: {
                                  ...prev.schedule,
                                  every:
                                    event.target.value === ""
                                      ? prev.schedule.every
                                      : Number(event.target.value),
                                },
                              }))
                            }
                            className="h-11 rounded-2xl [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          />
                        </FieldBlock>
                      )}

                      {draft.schedule.kind === "hours" ? (
                        <FieldBlock label={labels.scheduleMinuteOfHour}>
                          <Input
                            type="number"
                            min={0}
                            max={59}
                            step={1}
                            value={draft.schedule.minute}
                            onChange={(event) =>
                              onDraftChange((prev) => ({
                                ...prev,
                                schedule: {
                                  ...prev.schedule,
                                  minute:
                                    event.target.value === ""
                                      ? prev.schedule.minute
                                      : Number(event.target.value),
                                },
                              }))
                            }
                            className="h-11 rounded-2xl [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          />
                        </FieldBlock>
                      ) : null}
                    </div>

                    <div className="text-sm leading-6 text-[color:var(--theme-text-secondary)]">
                      {getScheduleSummary(labels, draft)}
                    </div>
                  </div>

                  <div className="grid gap-3 border-t border-[color:color-mix(in_srgb,var(--theme-border-primary)_56%,transparent)] pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_160px]">
                    <FieldBlock label={labels.maxRetries}>
                      <Input
                        type="number"
                        min={0}
                        max={20}
                        step={1}
                        value={draft.maxRetries}
                        onChange={(event) =>
                          onDraftChange((prev) => ({
                            ...prev,
                            maxRetries:
                              event.target.value === ""
                                ? prev.maxRetries
                                : Number(event.target.value),
                          }))
                        }
                        className="h-11 rounded-2xl [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                    </FieldBlock>

                    <FieldBlock label={labels.retryDelaySeconds}>
                      <Input
                        type="number"
                        min={1}
                        max={3600}
                        step={1}
                        value={draft.retryDelaySeconds}
                        onChange={(event) =>
                          onDraftChange((prev) => ({
                            ...prev,
                            retryDelaySeconds:
                              event.target.value === ""
                                ? prev.retryDelaySeconds
                                : Number(event.target.value),
                          }))
                        }
                        className="h-11 rounded-2xl [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                    </FieldBlock>

                    <FieldBlock label={labels.enabled}>
                      <div className="flex h-11 items-center justify-between rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_82%,transparent)] px-4">
                        <span className="text-sm text-[color:var(--theme-text-secondary)]">
                          {draft.enabled ? labels.statusOn : labels.statusOff}
                        </span>
                        <Switch
                          checked={draft.enabled}
                          onCheckedChange={(checked) =>
                            onDraftChange((prev) => ({ ...prev, enabled: checked }))
                          }
                        />
                      </div>
                    </FieldBlock>
                  </div>

                  {scheduleFeedback ? (
                    <div
                      className={cn(
                        "rounded-2xl border px-4 py-3 text-sm",
                        scheduleFeedback.tone === "error"
                          ? "border-[color:color-mix(in_srgb,var(--theme-error)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_12%,var(--theme-bg-secondary)_88%)] text-[color:var(--theme-error)]"
                          : "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_24%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)] text-[color:var(--theme-text-primary)]",
                      )}
                    >
                      {scheduleFeedback.message}
                    </div>
                  ) : null}

                  {selectedConnection && !selectedConnection.schedulable ? (
                    <div className="rounded-2xl border border-[color:color-mix(in_srgb,var(--theme-warning)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_10%,var(--theme-bg-secondary)_90%)] px-4 py-3 text-sm text-[color:var(--theme-warning)]">
                      {labels.validateSchedulableConnection}
                    </div>
                  ) : null}
                </div>
              </div>
            </aside>

            <section className="flex min-h-[18rem] min-w-0 flex-col overflow-hidden rounded-[22px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_68%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] shadow-[0_8px_18px_color-mix(in_srgb,var(--theme-shadow-color)_6%,transparent)] backdrop-blur-[8px]">
              <div className="flex items-center justify-between gap-3 border-b border-[color:var(--theme-border-primary)] px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[color:var(--theme-text-primary)]">
                    {labels.scriptFlow}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[color:var(--theme-text-secondary)]">
                    {labels.firstConditionFixed}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={onAddStep} className="h-9 rounded-2xl px-4">
                  <Plus className="h-4 w-4" />
                  {labels.addStep}
                </Button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pr-3 [scrollbar-gutter:stable] sm:px-5">
                <div className="space-y-3">
                  {draft.steps.map((step, index) => {
                    const script = scripts.find((item) => item.id === step.scriptId) ?? null;
                    return (
                      <div
                        key={step.id}
                        className="rounded-[18px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_78%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_48%,transparent)] p-4 shadow-[0_6px_14px_color-mix(in_srgb,var(--theme-shadow-color)_4%,transparent)]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,transparent)] px-2.5 py-1 text-[11px] font-medium text-[color:var(--theme-accent-primary)]">
                                #{index + 1}
                              </span>
                              <div className="truncate text-sm font-semibold text-[color:var(--theme-text-primary)]">
                                {script?.name ?? "--"}
                              </div>
                              {script ? (
                                <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                                  {script.commandsCount}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <StepActionButton
                              onClick={() => onMoveStep(index, -1)}
                              disabled={index === 0}
                              title={labels.moveUp}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </StepActionButton>
                            <StepActionButton
                              onClick={() => onMoveStep(index, 1)}
                              disabled={index === draft.steps.length - 1}
                              title={labels.moveDown}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </StepActionButton>
                            <StepActionButton
                              onClick={() => onRemoveStep(step.id)}
                              disabled={draft.steps.length <= 1}
                              destructive
                              title={labels.removeStep}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </StepActionButton>
                          </div>
                        </div>

                        <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1fr)_220px]">
                          <FieldBlock label={labels.stepScript}>
                            <SelectField
                              value={step.scriptId}
                              onChange={(value) => onUpdateStep(step.id, { scriptId: value })}
                            >
                              {scripts.map((scriptOption) => (
                                <option key={scriptOption.id} value={scriptOption.id}>
                                  {scriptOption.name} ({scriptOption.commandsCount})
                                </option>
                              ))}
                            </SelectField>
                          </FieldBlock>

                          <FieldBlock label={labels.stepCondition}>
                            <SelectField
                              value={index === 0 ? "always" : step.condition}
                              disabled={index === 0}
                              onChange={(value) =>
                                onUpdateStep(step.id, { condition: value as TaskCondition })
                              }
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
                            </SelectField>
                          </FieldBlock>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 pb-1 pt-0 sm:px-5 sm:pb-2 sm:pt-1">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="min-w-[7rem] rounded-2xl">
            {labels.cancel}
          </Button>
          <Button onClick={onSave} className="min-w-[7rem] rounded-2xl">
            {editing ? labels.saveUpdate : labels.saveCreate}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
