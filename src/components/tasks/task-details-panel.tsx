"use client";

import { useState } from "react";
import {
  AlarmClock,
  AlertTriangle,
  Clock3,
  Edit3,
  Play,
  Search,
  ScrollText,
  Server,
  Trash2,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { cn } from "@utils/cn";
import type { ScriptRecord } from "@models/scripts/script-model";
import {
  buildTaskMessagePreview,
  buildTaskFailureGroups,
  classifyTaskFailureGroup,
  getTaskEventSummary,
  highlightTextSegments,
  matchesTaskEventFilter,
  matchesTaskEventQuery,
  type TaskEventFilter,
  type TaskFailureGroupKey,
} from "@models/tasks/task-event-diagnostics";
import type {
  ConnectionOption,
  TaskRecord,
  TaskRuntimeEvent,
  TaskStep,
} from "@models/tasks/task-model";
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
  recentEvents: TaskRuntimeEvent[];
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

function ExpandableMessage({
  message,
  query,
  t,
}: {
  message: string;
  query: string;
  t: TranslateFn;
}) {
  const [expanded, setExpanded] = useState(false);
  const preview = buildTaskMessagePreview(message);
  const displayText = expanded ? message || "--" : preview.text;

  return (
    <div>
      <p className="break-words text-sm leading-6 text-[color:var(--theme-text-primary)]">
        {highlightTextSegments(displayText, query).map((segment, index) => (
          <span
            key={`${index}-${segment.text}`}
            className={
              segment.match
                ? "rounded bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_18%,transparent)] px-0.5 text-[color:var(--theme-text-primary)]"
                : undefined
            }
          >
            {segment.text}
          </span>
        ))}
      </p>
      {preview.truncated ? (
        <div className="mt-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setExpanded((value) => !value)}
            className="h-8"
          >
            {expanded
              ? t("taskDetails.collapseMessage")
              : t("taskDetails.expandMessage")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function getFailureGroupLabel(key: TaskFailureGroupKey, t: TranslateFn) {
  switch (key) {
    case "auth":
      return t("taskDetails.failureAuth");
    case "timeout":
      return t("taskDetails.failureTimeout");
    case "network":
      return t("taskDetails.failureNetwork");
    case "command":
      return t("taskDetails.failureCommand");
    case "scheduler":
      return t("taskDetails.failureScheduler");
    default:
      return t("taskDetails.failureOther");
  }
}

export function TaskDetailsPanel({
  locale,
  t,
  selectedTask,
  connection,
  scriptItems,
  latestRun,
  recentEvents,
  onRunTask,
  onEditTask,
  onDeleteTask,
}: TaskDetailsPanelProps) {
  const schedulable = connection?.schedulable ?? false;
  const [eventFilter, setEventFilter] = useState<TaskEventFilter>("all");
  const [eventQuery, setEventQuery] = useState("");
  const [showAllEvents, setShowAllEvents] = useState(false);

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
  const filteredRecentEvents = recentEvents
    .filter((event) => matchesTaskEventFilter(event.status, eventFilter))
    .filter((event) => matchesTaskEventQuery(event, eventQuery));
  const visibleRecentEvents = showAllEvents
    ? filteredRecentEvents
    : filteredRecentEvents.slice(0, 4);
  const eventSummary = getTaskEventSummary(recentEvents);
  const failureGroups = buildTaskFailureGroups(recentEvents).slice(0, 4);
  const eventFilterOptions: Array<{
    value: TaskEventFilter;
    label: string;
  }> = [
    { value: "all", label: t("taskDetails.filterAll") },
    { value: "active", label: t("taskDetails.filterActive") },
    { value: "success", label: t("taskDetails.filterSuccess") },
    { value: "failed", label: t("taskDetails.filterFailed") },
  ];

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
            <ExpandableMessage message={latestRun.message} query="" t={t} />
          </div>
        ) : null}

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <DetailField
            label={t("taskDetails.eventTotal")}
            value={String(eventSummary.total)}
            mono
          />
          <DetailField
            label={t("taskDetails.eventActive")}
            value={String(eventSummary.active)}
            mono
          />
          <DetailField
            label={t("taskDetails.eventSuccess")}
            value={String(eventSummary.success)}
            mono
          />
          <DetailField
            label={t("taskDetails.eventFailed")}
            value={String(eventSummary.failed)}
            mono
          />
        </div>

        <div className="mt-4 rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
            <AlertTriangle className="h-4 w-4" />
            <span>{t("taskDetails.failureGroups")}</span>
          </div>
          {failureGroups.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {failureGroups.map((group) => (
                <div
                  key={group.key}
                  className="app-surface-card rounded-[12px] border border-[color:var(--theme-border-primary)] px-3 py-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-[color:var(--theme-text-primary)]">
                      {getFailureGroupLabel(group.key, t)}
                    </span>
                    <span className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_12%,var(--theme-bg-secondary)_88%)] px-2 py-0.5 text-[11px] text-[color:var(--theme-warning)]">
                      {group.count}
                    </span>
                  </div>
                  <div className="mt-2 text-[11px] text-[color:var(--theme-text-tertiary)]">
                    {formatDateTime(group.latestCreatedAt, locale)}
                  </div>
                  <div className="mt-2">
                    <ExpandableMessage message={group.latestMessage || "--"} query="" t={t} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-[12px] border border-dashed border-[color:var(--theme-border-primary)] px-4 py-6 text-center text-sm text-[color:var(--theme-text-secondary)]">
              {t("taskDetails.noFailureGroups")}
            </div>
          )}
        </div>

        <div className="mt-4 rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[color:var(--theme-text-secondary)]">
              <Clock3 className="h-4 w-4" />
              <span>{t("taskDetails.recentEvents")}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {eventFilterOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    setEventFilter(option.value);
                    setShowAllEvents(false);
                  }}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                    eventFilter === option.value
                      ? "border-[color:var(--theme-accent-primary)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,transparent)] text-[color:var(--theme-accent-primary)]"
                      : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)] hover:bg-[color:var(--theme-bg-hover)]",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mb-3">
            <Input
              value={eventQuery}
              onChange={(event) => {
                setEventQuery(event.target.value);
                setShowAllEvents(false);
              }}
              placeholder={t("taskDetails.searchEventsPlaceholder")}
              leftIcon={<Search className="h-4 w-4" />}
            />
          </div>
          {filteredRecentEvents.length > 0 ? (
            <div className="space-y-2">
              {visibleRecentEvents.map((event) => (
                <div
                  key={`${event.taskId}:${event.createdAt}:${event.status}:${event.message}`}
                  className="app-surface-card rounded-[12px] border border-[color:var(--theme-border-primary)] px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2 py-0.5 text-[11px]",
                          event.status === "completed" || event.status === "stepSuccess"
                            ? "border-[color:color-mix(in_srgb,var(--theme-success)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]"
                            : event.status === "failed" || event.status === "stepFailed"
                              ? "border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-error)]"
                              : "border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-warning)]",
                        )}
                      >
                        {event.status}
                      </span>
                      {classifyTaskFailureGroup(event) ? (
                        <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2 py-0.5 text-[11px] text-[color:var(--theme-text-secondary)]">
                          {getFailureGroupLabel(classifyTaskFailureGroup(event)!, t)}
                        </span>
                      ) : null}
                    </div>
                    <span className="text-[11px] text-[color:var(--theme-text-tertiary)]">
                      {formatDateTime(event.createdAt, locale)}
                    </span>
                  </div>
                  <div className="mt-2">
                    <ExpandableMessage message={event.message || "--"} query={eventQuery} t={t} />
                  </div>
                </div>
              ))}
              {filteredRecentEvents.length > 4 ? (
                <div className="pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAllEvents((value) => !value)}
                    className="h-8"
                  >
                    {showAllEvents
                      ? t("taskDetails.showLessEvents")
                      : t("taskDetails.showMoreEvents", {
                          count: filteredRecentEvents.length - 4,
                        })}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded-[12px] border border-dashed border-[color:var(--theme-border-primary)] px-4 py-6 text-center text-sm text-[color:var(--theme-text-secondary)]">
              {eventQuery.trim()
                ? t("taskDetails.noSearchMatches")
                : t("taskDetails.noRecentEvents")}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
