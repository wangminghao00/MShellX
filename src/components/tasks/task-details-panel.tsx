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
import type { Locale, TranslateFn } from "@i18n/messages";

type TaskDetailScript = {
  step: TaskStep;
  index: number;
  script: ScriptRecord | null;
};

type TaskDetailsPanelProps = {
  locale: Locale;
  t: TranslateFn;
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

function formatDateTime(value: number, locale: Locale) {
  return new Intl.DateTimeFormat(locale, {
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

function getConditionLabel(condition: TaskStep["condition"], t: TranslateFn) {
  if (condition === "always") {
    return t("taskPage.conditionAlways");
  }
  if (condition === "onSuccess") {
    return t("taskPage.conditionSuccess");
  }
  return t("taskPage.conditionFailure");
}

export function TaskDetailsPanel({
  locale,
  t,
  selectedTask,
  connection,
  scriptItems,
  latestRun,
  onRunTask,
  onEditTask,
  onDeleteTask,
}: TaskDetailsPanelProps) {
  const schedulable = connection?.schedulable ?? false;

  if (!selectedTask) {
    return (
      <aside className="app-surface-card flex h-full min-h-[24rem] flex-col rounded-[18px] p-2">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_68%,transparent)] text-[var(--theme-accent-primary)]">
            <AlarmClock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[color:var(--theme-text-primary)]">
              {t("taskDetails.title")}
            </h2>
            <p className="text-xs text-[color:var(--theme-text-secondary)]">
              {t("taskDetails.subtitle")}
            </p>
          </div>
        </div>

        <div className="app-surface-dense mt-3 flex flex-1 flex-col items-center justify-center rounded-[14px] border-dashed px-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-[14px] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] text-[color:var(--theme-text-secondary)]">
            <ScrollText className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[color:var(--theme-text-primary)]">
            {t("taskDetails.emptyTitle")}
          </h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {t("taskDetails.emptyDesc")}
          </p>
        </div>
      </aside>
    );
  }

  const latestRunLabel = latestRun
    ? `${latestRun.status} · ${formatDateTime(latestRun.createdAt, locale)}`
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
                {selectedTask.enabled ? t("taskPage.statusOn") : t("taskPage.statusOff")}
              </span>
            </div>
            <p className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
              {t("taskDetails.subtitle")}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => onRunTask(selectedTask)}
            disabled={!schedulable}
            title={!schedulable ? t("taskPage.validateSchedulableConnection") : undefined}
          >
            <Play className="h-4 w-4" />
            {t("taskDetails.runNow")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => onEditTask(selectedTask)}>
            <Edit3 className="h-4 w-4" />
            {t("taskDetails.edit")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] text-[color:var(--theme-error)] hover:bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] hover:text-[color:var(--theme-error)]"
            onClick={() => onDeleteTask(selectedTask)}
          >
            <Trash2 className="h-4 w-4" />
            {t("taskDetails.delete")}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-1 py-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <DetailField
            label={t("taskDetails.connection")}
            value={
              connection
                ? `${connection.name} (${connection.protocol.toUpperCase()} ${connection.host}:${connection.port})`
                : t("taskDetails.unknownConnection")
            }
          />
          <DetailField label={t("taskDetails.schedule")} value={selectedTask.cronExpression} mono />
          <DetailField
            label={t("taskDetails.status")}
            value={selectedTask.enabled ? t("taskPage.statusOn") : t("taskPage.statusOff")}
          />
          <DetailField label={t("taskDetails.lastRun")} value={latestRunLabel} />
          <DetailField label={t("taskDetails.createdAt")} value={formatDateTime(selectedTask.createdAt, locale)} />
          <DetailField label={t("taskDetails.updatedAt")} value={formatDateTime(selectedTask.updatedAt, locale)} />
        </div>

        {!schedulable ? (
          <div className="mt-4 rounded-[14px] border border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_12%,var(--theme-bg-secondary)_88%)] px-4 py-3 text-sm text-[color:var(--theme-warning)]">
            {t("taskPage.validateSchedulableConnection")}
          </div>
        ) : null}

        <div className="mt-4 rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
            <Server className="h-4 w-4" />
            <span>{t("taskDetails.scriptList")}</span>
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
                          {t("taskDetails.step")} #{index + 1}
                        </div>
                        <div className="mt-1 truncate text-sm font-semibold text-[color:var(--theme-text-primary)]">
                          {script?.name ?? t("taskDetails.unknownScript")}
                        </div>
                      </div>
                      <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2 py-0.5 text-[11px] text-[color:var(--theme-text-secondary)]">
                        {getConditionLabel(step.condition, t)}
                      </span>
                    </div>

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <DetailField
                        label={t("taskDetails.scriptType")}
                        value={script?.type ?? t("taskDetails.unknownScript")}
                      />
                      <DetailField
                        label={t("taskDetails.commands")}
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
                            {t("taskDetails.moreCommands", { count: commands.length - 4 })}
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
              {t("taskDetails.noScripts")}
            </div>
          )}
        </div>

        {latestRun?.message ? (
          <div className="mt-4 rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <Clock3 className="h-4 w-4" />
              <span>{t("taskDetails.latestMessage")}</span>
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
