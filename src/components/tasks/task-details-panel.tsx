"use client";

import {
  AlarmClock,
  Clock3,
  Edit3,
  Play,
  ScrollText,
  Server,
  Trash2,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { cn } from "@utils/cn";
import type { ScriptRecord } from "@models/scripts/script-model";
import type { ConnectionOption, TaskRecord, TaskStep } from "@models/tasks/task-model";

type TaskDetailScript = {
  step: TaskStep;
  index: number;
  script: ScriptRecord | null;
};

type TaskDetailsPanelProps = {
  isEnglish: boolean;
  selectedTask: TaskRecord | null;
  connection: ConnectionOption | null;
  scriptItems: TaskDetailScript[];
  latestRun: {
    status: string;
    message: string;
    createdAt: number;
  } | null;
  onRunTask: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
};

function formatDateTime(value: number, isEnglish: boolean) {
  return new Intl.DateTimeFormat(isEnglish ? "en-US" : "zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function DetailField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="app-surface-dense rounded-[14px] p-3">
      <div className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--theme-text-tertiary)]">
        {label}
      </div>
      <div
        className={cn(
          "mt-1 break-all text-sm text-[color:var(--theme-text-primary)]",
          mono ? "font-mono" : "",
        )}
      >
        {value || "--"}
      </div>
    </div>
  );
}

function getConditionLabel(condition: TaskStep["condition"], isEnglish: boolean) {
  if (condition === "always") {
    return isEnglish ? "Always" : "总是执行";
  }
  if (condition === "onSuccess") {
    return isEnglish ? "If Previous Success" : "前一步成功时执行";
  }
  return isEnglish ? "If Previous Failed" : "前一步失败时执行";
}

export function TaskDetailsPanel({
  isEnglish,
  selectedTask,
  connection,
  scriptItems,
  latestRun,
  onRunTask,
  onEditTask,
  onDeleteTask,
}: TaskDetailsPanelProps) {
  const text = {
    title: isEnglish ? "Task Details" : "任务详情",
    subtitle: isEnglish
      ? "Review task metadata and the script flow on the right."
      : "查看任务元信息与脚本流程。",
    emptyTitle: isEnglish ? "No task selected" : "未选择任务",
    emptyDesc: isEnglish
      ? "Select a task from the left list to inspect and manage it."
      : "从左侧列表中选择一个任务查看和管理。",
    connection: isEnglish ? "Connection" : "连接",
    schedule: isEnglish ? "Schedule" : "调度",
    status: isEnglish ? "Status" : "状态",
    createdAt: isEnglish ? "Created" : "创建时间",
    updatedAt: isEnglish ? "Updated" : "更新时间",
    lastRun: isEnglish ? "Last Run" : "最近执行",
    runNow: isEnglish ? "Run Now" : "立即执行",
    edit: isEnglish ? "Edit" : "编辑",
    delete: isEnglish ? "Delete" : "删除",
    scriptList: isEnglish ? "Script List" : "脚本列表",
    noScripts: isEnglish ? "No scripts in this task." : "当前任务没有脚本。",
    latestMessage: isEnglish ? "Latest Message" : "最近消息",
    step: isEnglish ? "Step" : "步骤",
    scriptType: isEnglish ? "Type" : "类型",
    commands: isEnglish ? "Commands" : "命令数",
    moreCommands: (count: number) =>
      isEnglish ? `+${count} more commands` : `另有 ${count} 条命令`,
    unknownScript: isEnglish ? "Unknown Script" : "未知脚本",
    unknownConnection: isEnglish ? "Unknown Connection" : "未知连接",
  };

  if (!selectedTask) {
    return (
      <aside className="app-surface-card flex h-full min-h-[24rem] flex-col rounded-[18px] p-2">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_68%,transparent)] text-[var(--theme-accent-primary)]">
            <AlarmClock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[color:var(--theme-text-primary)]">
              {text.title}
            </h2>
            <p className="text-xs text-[color:var(--theme-text-secondary)]">
              {text.subtitle}
            </p>
          </div>
        </div>

        <div className="app-surface-dense mt-3 flex flex-1 flex-col items-center justify-center rounded-[14px] border-dashed px-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-[14px] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] text-[color:var(--theme-text-secondary)]">
            <ScrollText className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[color:var(--theme-text-primary)]">
            {text.emptyTitle}
          </h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {text.emptyDesc}
          </p>
        </div>
      </aside>
    );
  }

  const latestRunLabel = latestRun
    ? `${latestRun.status} · ${formatDateTime(latestRun.createdAt, isEnglish)}`
    : "--";

  return (
      <aside className="app-surface-card flex h-full min-h-[24rem] flex-col overflow-hidden rounded-[18px] p-2">
      <div className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] px-4 py-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_68%,transparent)] text-[var(--theme-accent-primary)]">
            <AlarmClock className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-[color:var(--theme-text-primary)]">
                {selectedTask.name}
              </h2>
              <span
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px]",
                  selectedTask.enabled
                    ? "border-[color:color-mix(in_srgb,var(--theme-success)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]"
                    : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]",
                )}
              >
                {selectedTask.enabled ? (isEnglish ? "Enabled" : "启用") : (isEnglish ? "Disabled" : "停用")}
              </span>
            </div>
            <p className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
              {text.subtitle}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onRunTask(selectedTask)}>
            <Play className="h-4 w-4" />
            {text.runNow}
          </Button>
          <Button size="sm" variant="outline" onClick={() => onEditTask(selectedTask)}>
            <Edit3 className="h-4 w-4" />
            {text.edit}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] text-[color:var(--theme-error)] hover:bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] hover:text-[color:var(--theme-error)]"
            onClick={() => onDeleteTask(selectedTask)}
          >
            <Trash2 className="h-4 w-4" />
            {text.delete}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-1 py-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <DetailField
            label={text.connection}
            value={
              connection
                ? `${connection.name} (${connection.protocol.toUpperCase()} ${connection.host}:${connection.port})`
                : text.unknownConnection
            }
          />
          <DetailField label={text.schedule} value={selectedTask.cronExpression} mono />
          <DetailField
            label={text.status}
            value={selectedTask.enabled ? (isEnglish ? "Enabled" : "启用") : (isEnglish ? "Disabled" : "停用")}
          />
          <DetailField label={text.lastRun} value={latestRunLabel} />
          <DetailField label={text.createdAt} value={formatDateTime(selectedTask.createdAt, isEnglish)} />
          <DetailField label={text.updatedAt} value={formatDateTime(selectedTask.updatedAt, isEnglish)} />
        </div>

        <div className="mt-4 rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
            <Server className="h-4 w-4" />
            <span>{text.scriptList}</span>
          </div>

          {scriptItems.length > 0 ? (
            <div className="space-y-3">
              {scriptItems.map(({ step, index, script }) => {
                const commands = script?.commands ?? [];
                return (
                  <div
                    key={step.id}
                    className="app-surface-card rounded-[14px] border border-[color:var(--theme-border-primary)] p-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                          {text.step} #{index + 1}
                        </div>
                        <div className="mt-1 truncate text-sm font-semibold text-[color:var(--theme-text-primary)]">
                          {script?.name ?? text.unknownScript}
                        </div>
                      </div>
                      <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2 py-0.5 text-[11px] text-[color:var(--theme-text-secondary)]">
                        {getConditionLabel(step.condition, isEnglish)}
                      </span>
                    </div>

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <DetailField
                        label={text.scriptType}
                        value={script?.type ?? text.unknownScript}
                      />
                      <DetailField
                        label={text.commands}
                        value={String(commands.length)}
                      />
                    </div>

                    {commands.length > 0 ? (
                      <div className="mt-3 rounded-[12px] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_84%,transparent)] px-3 py-2 text-xs text-[color:var(--theme-text-secondary)]">
                        <div className="space-y-1">
                          {commands.slice(0, 4).map((command, commandIndex) => (
                            <div key={`${step.id}-cmd-${commandIndex}`} className="break-all font-mono">
                              {command}
                            </div>
                          ))}
                        </div>
                        {commands.length > 4 ? (
                          <div className="mt-2 text-[11px] text-[color:var(--theme-text-tertiary)]">
                            {text.moreCommands(commands.length - 4)}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-[14px] border border-dashed border-[color:var(--theme-border-primary)] px-4 py-6 text-center text-sm text-[color:var(--theme-text-secondary)]">
              {text.noScripts}
            </div>
          )}
        </div>

        {latestRun?.message ? (
          <div className="mt-4 rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <Clock3 className="h-4 w-4" />
              <span>{text.latestMessage}</span>
            </div>
            <p className="break-words text-sm leading-6 text-[color:var(--theme-text-primary)]">
              {latestRun.message}
            </p>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
