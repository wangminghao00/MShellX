"use client";

import { useState } from "react";
import {
  AlarmClock,
  AlertTriangle,
  Clock3,
  Edit3,
  Play,
  ScrollText,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import {
  TabsContent,
  TabsUnderline,
  TabsUnderlineList,
  TabsUnderlineTrigger,
} from "@components/ui/tabs";
import { cn } from "@utils/cn";
import type { ScriptRecord } from "@models/scripts/script-model";
import {
  buildTaskFailureGroups,
  buildTaskMessagePreview,
  classifyTaskFailureGroup,
  getTaskEventSummary,
  highlightTextSegments,
  matchesTaskEventFilter,
  matchesTaskEventQuery,
  type TaskEventFilter,
  type TaskFailureGroupKey,
} from "@models/tasks/task-event-diagnostics";
import { formatTaskSchedule } from "@models/tasks/task-page-utils";
import type {
  ConnectionOption,
  TaskRecord,
  TaskRuntimeEvent,
  TaskStep,
} from "@models/tasks/task-model";
import type { Locale, TranslateFn } from "@i18n/messages";

export type TaskDetailsTab = "overview" | "steps" | "runs" | "failures";

export type TaskDetailScript = {
  step: TaskStep;
  index: number;
  script: ScriptRecord | null;
};

type TaskDetailsPanelProps = {
  locale: Locale;
  t: TranslateFn;
  activeTab: TaskDetailsTab;
  selectedTask: TaskRecord | null;
  connection: ConnectionOption | null;
  scriptItems: TaskDetailScript[];
  latestRun: {
    status: string;
    message: string;
    createdAt: number;
  } | null;
  recentEvents: TaskRuntimeEvent[];
  eventFilter: TaskEventFilter;
  eventQuery: string;
  showAllEvents: boolean;
  onTabChange: (value: TaskDetailsTab) => void;
  onEventFilterChange: (value: TaskEventFilter) => void;
  onEventQueryChange: (value: string) => void;
  onToggleShowAllEvents: () => void;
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

function getConditionLabel(condition: TaskStep["condition"], t: TranslateFn) {
  if (condition === "always") {
    return t("taskPage.conditionAlways");
  }
  if (condition === "onSuccess") {
    return t("taskPage.conditionSuccess");
  }
  return t("taskPage.conditionFailure");
}

function getStatusPillClass(status: string | null) {
  if (!status) {
    return "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]";
  }

  if (status === "completed" || status === "stepSuccess") {
    return "border-[color:color-mix(in_srgb,var(--theme-success)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]";
  }

  if (status === "failed" || status === "stepFailed") {
    return "border-[color:color-mix(in_srgb,var(--theme-error)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-error)]";
  }

  return "border-[color:color-mix(in_srgb,var(--theme-warning)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-warning)]";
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

function InspectorMetric({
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
      <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-tertiary)]">
        {label}
      </div>
      <div
        className={cn(
          "mt-2 break-all text-sm text-[color:var(--theme-text-primary)]",
          mono ? "font-mono" : "",
        )}
      >
        {value || "--"}
      </div>
    </div>
  );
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
                ? "rounded bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_18%,transparent)] px-0.5"
                : undefined
            }
          >
            {segment.text}
          </span>
        ))}
      </p>
      {preview.truncated ? (
        <div className="mt-3">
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

function EmptyInspector({ t }: { t: TranslateFn }) {
  return (
    <aside className="app-surface-card flex h-full min-h-[24rem] flex-col rounded-[18px] p-3">
      <div className="app-surface-dense rounded-[14px] px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_68%,transparent)] text-[color:var(--theme-accent-primary)]">
            <AlarmClock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[color:var(--theme-text-primary)]">
              {t("taskDetails.title")}
            </h2>
            <p className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
              {t("taskDetails.subtitle")}
            </p>
          </div>
        </div>
      </div>

      <div className="app-surface-dense mt-3 flex flex-1 flex-col items-center justify-center rounded-[14px] border-dashed px-8 text-center">
        <div className="max-w-sm text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[14px] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] text-[color:var(--theme-text-secondary)]">
            <ScrollText className="h-7 w-7" />
          </div>
          <h3 className="mt-5 text-lg font-semibold text-[color:var(--theme-text-primary)]">
            {t("taskDetails.emptyTitle")}
          </h3>
          <p className="mt-2 text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {t("taskDetails.emptyDesc")}
          </p>
        </div>
      </div>
    </aside>
  );
}

export function TaskDetailsPanel({
  locale,
  t,
  activeTab,
  selectedTask,
  connection,
  scriptItems,
  latestRun,
  recentEvents,
  eventFilter,
  eventQuery,
  showAllEvents,
  onTabChange,
  onEventFilterChange,
  onEventQueryChange,
  onToggleShowAllEvents,
  onRunTask,
  onEditTask,
  onDeleteTask,
}: TaskDetailsPanelProps) {
  if (!selectedTask) {
    return <EmptyInspector t={t} />;
  }

  const schedulable = connection?.schedulable ?? false;
  const scheduleLabel = formatTaskSchedule(selectedTask.schedule, t);
  const latestRunLabel = latestRun
    ? `${latestRun.status} · ${formatDateTime(latestRun.createdAt, locale)}`
    : "--";
  const eventSummary = getTaskEventSummary(recentEvents);
  const filteredEvents = recentEvents
    .filter((event) => matchesTaskEventFilter(event.status, eventFilter))
    .filter((event) => matchesTaskEventQuery(event, eventQuery));
  const visibleEvents = showAllEvents ? filteredEvents : filteredEvents.slice(0, 6);
  const failureGroups = buildTaskFailureGroups(recentEvents);
  const eventFilterOptions: Array<{ value: TaskEventFilter; label: string }> = [
    { value: "all", label: t("taskDetails.filterAll") },
    { value: "active", label: t("taskDetails.filterActive") },
    { value: "success", label: t("taskDetails.filterSuccess") },
    { value: "failed", label: t("taskDetails.filterFailed") },
  ];

  return (
    <aside className="app-surface-card flex h-full min-h-[24rem] flex-col overflow-hidden rounded-[18px] p-3">
      <div className="app-surface-dense rounded-[14px] px-4 py-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_68%,transparent)] text-[color:var(--theme-accent-primary)]">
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
                    ? "border-[color:color-mix(in_srgb,var(--theme-success)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]"
                    : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]",
                )}
              >
                {selectedTask.enabled ? t("taskPage.statusOn") : t("taskPage.statusOff")}
              </span>
              <span
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px]",
                  getStatusPillClass(latestRun?.status ?? null),
                )}
              >
                {latestRun?.status ?? t("taskDetails.lastRun")}
              </span>
            </div>
            <p className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
              {connection
                ? `${connection.name} (${connection.protocol.toUpperCase()} ${connection.host}:${connection.port})`
                : t("taskDetails.unknownConnection")}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                {scheduleLabel}
              </span>
              <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                {scriptItems.length} {t("taskDetails.stepsTab")}
              </span>
              <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                {t("taskPage.maxRetries")} {selectedTask.maxRetries} · {t("taskPage.retryDelaySeconds")} {selectedTask.retryDelaySeconds}s
              </span>
            </div>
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

      <TabsUnderline
        value={activeTab}
        onValueChange={(value) => onTabChange(value as TaskDetailsTab)}
        className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <TabsUnderlineList className="shrink-0 px-1">
          <TabsUnderlineTrigger value="overview">
            {t("taskDetails.overviewTab")}
          </TabsUnderlineTrigger>
          <TabsUnderlineTrigger value="steps">
            {t("taskDetails.stepsTab")}
          </TabsUnderlineTrigger>
          <TabsUnderlineTrigger value="runs">
            {t("taskDetails.runsTab")}
          </TabsUnderlineTrigger>
          <TabsUnderlineTrigger value="failures">
            {t("taskDetails.failuresTab")}
          </TabsUnderlineTrigger>
        </TabsUnderlineList>

        <div className="min-h-0 flex-1 overflow-auto px-1 pb-1 pt-3">
          <TabsContent value="overview" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <InspectorMetric
                label={t("taskDetails.connection")}
                value={
                  connection
                    ? `${connection.name} (${connection.protocol.toUpperCase()} ${connection.host}:${connection.port})`
                    : t("taskDetails.unknownConnection")
                }
              />
              <InspectorMetric
                label={t("taskDetails.schedule")}
                value={scheduleLabel}
              />
              <InspectorMetric
                label={t("taskDetails.status")}
                value={selectedTask.enabled ? t("taskPage.statusOn") : t("taskPage.statusOff")}
              />
              <InspectorMetric label={t("taskDetails.lastRun")} value={latestRunLabel} />
              <InspectorMetric
                label={t("taskPage.maxRetries")}
                value={String(selectedTask.maxRetries)}
                mono
              />
              <InspectorMetric
                label={t("taskPage.retryDelaySeconds")}
                value={`${selectedTask.retryDelaySeconds}s`}
                mono
              />
              <InspectorMetric
                label={t("taskDetails.createdAt")}
                value={formatDateTime(selectedTask.createdAt, locale)}
              />
              <InspectorMetric
                label={t("taskDetails.updatedAt")}
                value={formatDateTime(selectedTask.updatedAt, locale)}
              />
            </div>

            {!schedulable ? (
              <div className="rounded-[14px] border border-[color:color-mix(in_srgb,var(--theme-warning)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_10%,var(--theme-bg-secondary)_90%)] px-4 py-3 text-sm text-[color:var(--theme-warning)]">
                {t("taskPage.validateSchedulableConnection")}
              </div>
            ) : null}

            {latestRun?.message ? (
              <div className="app-surface-dense rounded-[14px] p-4">
                <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-tertiary)]">
                  <Clock3 className="h-4 w-4" />
                  <span>{t("taskDetails.latestMessage")}</span>
                </div>
                <ExpandableMessage message={latestRun.message} query="" t={t} />
              </div>
            ) : null}
          </TabsContent>

          <TabsContent value="steps" className="space-y-3">
            {scriptItems.length > 0 ? (
              <div className="space-y-3">
                {scriptItems.map(({ step, index, script }) => {
                  const commands = script?.commands ?? [];
                  return (
                    <div
                      key={step.id}
                      className="app-surface-dense rounded-[14px] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-tertiary)]">
                            {t("taskDetails.step")} #{index + 1}
                          </div>
                          <div className="mt-2 truncate text-sm font-semibold text-[color:var(--theme-text-primary)]">
                            {script?.name ?? t("taskDetails.unknownScript")}
                          </div>
                        </div>
                        <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-3 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                          {getConditionLabel(step.condition, t)}
                        </span>
                      </div>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        <InspectorMetric
                          label={t("taskDetails.scriptType")}
                          value={script?.type ?? t("taskDetails.unknownScript")}
                        />
                        <InspectorMetric
                          label={t("taskDetails.commands")}
                          value={String(commands.length)}
                          mono
                        />
                        <InspectorMetric
                          label={t("taskDetails.connection")}
                          value={connection?.name ?? t("taskDetails.unknownConnection")}
                        />
                      </div>

                      <div className="mt-4 rounded-[12px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_76%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_46%,transparent)] px-4 py-3">
                        {commands.length > 0 ? (
                          <div className="space-y-2">
                            {commands.slice(0, 4).map((command, commandIndex) => (
                              <div
                                key={`${step.id}-cmd-${commandIndex}`}
                                className="break-all rounded-lg bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_86%,transparent)] px-3 py-2 font-mono text-xs text-[color:var(--theme-text-secondary)]"
                              >
                                {command}
                              </div>
                            ))}
                            {commands.length > 4 ? (
                              <div className="text-[11px] text-[color:var(--theme-text-tertiary)]">
                                {t("taskDetails.moreCommands", {
                                  count: commands.length - 4,
                                })}
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <div className="text-sm text-[color:var(--theme-text-secondary)]">
                            {t("taskDetails.noScripts")}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-[14px] border border-dashed border-[color:var(--theme-border-primary)] px-6 py-12 text-center text-sm text-[color:var(--theme-text-secondary)]">
                {t("taskDetails.noScripts")}
              </div>
            )}
          </TabsContent>

          <TabsContent value="runs" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <InspectorMetric label={t("taskDetails.eventTotal")} value={String(eventSummary.total)} mono />
              <InspectorMetric label={t("taskDetails.eventActive")} value={String(eventSummary.active)} mono />
              <InspectorMetric label={t("taskDetails.eventSuccess")} value={String(eventSummary.success)} mono />
              <InspectorMetric label={t("taskDetails.eventFailed")} value={String(eventSummary.failed)} mono />
            </div>

            <div className="app-surface-dense rounded-[14px] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-tertiary)]">
                  <Clock3 className="h-4 w-4" />
                  <span>{t("taskDetails.recentEvents")}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {eventFilterOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => onEventFilterChange(option.value)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs transition-colors",
                        eventFilter === option.value
                          ? "border-[color:var(--theme-accent-primary)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,transparent)] text-[color:var(--theme-accent-primary)]"
                          : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_32%,transparent)] text-[color:var(--theme-text-secondary)] hover:bg-[color:var(--theme-bg-hover)]",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4">
                <Input
                  value={eventQuery}
                  onChange={(event) => onEventQueryChange(event.target.value)}
                  placeholder={t("taskDetails.searchEventsPlaceholder")}
                  leftIcon={<Search className="h-4 w-4" />}
                />
              </div>

              {filteredEvents.length > 0 ? (
                <div className="mt-4 space-y-3">
                  {visibleEvents.map((event) => {
                    const failureGroup = classifyTaskFailureGroup(event);
                    return (
                      <div
                        key={`${event.taskId}:${event.createdAt}:${event.status}:${event.message}`}
                        className="rounded-[12px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_78%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_44%,transparent)] px-4 py-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "rounded-full border px-2.5 py-1 text-[11px]",
                                getStatusPillClass(event.status),
                              )}
                            >
                              {event.status}
                            </span>
                            {failureGroup ? (
                              <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                                {getFailureGroupLabel(failureGroup, t)}
                              </span>
                            ) : null}
                          </div>
                          <span className="text-[11px] text-[color:var(--theme-text-tertiary)]">
                            {formatDateTime(event.createdAt, locale)}
                          </span>
                        </div>
                        <div className="mt-3">
                          <ExpandableMessage message={event.message || "--"} query={eventQuery} t={t} />
                        </div>
                      </div>
                    );
                  })}

                  {filteredEvents.length > 6 ? (
                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={onToggleShowAllEvents}
                        className="h-8"
                      >
                        {showAllEvents
                          ? t("taskDetails.showLessEvents")
                          : t("taskDetails.showMoreEvents", {
                              count: filteredEvents.length - 6,
                            })}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="mt-4 rounded-[14px] border border-dashed border-[color:var(--theme-border-primary)] px-6 py-10 text-center text-sm text-[color:var(--theme-text-secondary)]">
                  {eventQuery.trim()
                    ? t("taskDetails.noSearchMatches")
                    : t("taskDetails.noRecentEvents")}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="failures" className="space-y-3">
            {failureGroups.length > 0 ? (
              <div className="grid gap-3 xl:grid-cols-2">
                {failureGroups.map((group) => (
                  <div
                    key={group.key}
                    className="app-surface-dense rounded-[14px] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-tertiary)]">
                          <AlertTriangle className="h-4 w-4" />
                          <span>{t("taskDetails.failureGroups")}</span>
                        </div>
                        <div className="mt-2 text-sm font-semibold text-[color:var(--theme-text-primary)]">
                          {getFailureGroupLabel(group.key, t)}
                        </div>
                      </div>
                      <span className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-warning)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_12%,var(--theme-bg-secondary)_88%)] px-3 py-1 text-xs text-[color:var(--theme-warning)]">
                        {group.count}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <InspectorMetric
                        label={t("taskDetails.lastRun")}
                        value={formatDateTime(group.latestCreatedAt, locale)}
                      />
                      <InspectorMetric
                        label={t("taskDetails.status")}
                        value={getFailureGroupLabel(group.key, t)}
                      />
                    </div>

                    <div className="mt-4 rounded-[12px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_76%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_44%,transparent)] p-4">
                      <ExpandableMessage message={group.latestMessage || "--"} query="" t={t} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-[14px] border border-dashed border-[color:var(--theme-border-primary)] px-6 py-12 text-center text-sm text-[color:var(--theme-text-secondary)]">
                {t("taskDetails.noFailureGroups")}
              </div>
            )}
          </TabsContent>
        </div>
      </TabsUnderline>
    </aside>
  );
}
