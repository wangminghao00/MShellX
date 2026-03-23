"use client";

import { CheckSquare, Edit3, Play, Search, Square, Trash2, AlarmClock } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { useI18n } from "@hooks/app/use-i18n";
import { cn } from "@utils/cn";
import type { TaskPageLabels } from "@models/tasks/task-page-labels";
import { describeTaskSteps } from "@models/tasks/task-page-utils";
import type { ConnectionOption, ScriptOption, TaskRecord } from "@models/tasks/task-model";

export function TasksControlsCard({
  labels,
  query,
  selectedCount,
  allVisibleSelected,
  onQueryChange,
  onToggleVisibleSelection,
  onDeleteSelected,
}: {
  labels: TaskPageLabels;
  query: string;
  selectedCount: number;
  allVisibleSelected: boolean;
  onQueryChange: (value: string) => void;
  onToggleVisibleSelection: () => void;
  onDeleteSelected: () => void;
}) {
  return (
    <div className="app-surface-card app-tech-panel rounded-xl p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[18rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--muted-foreground)]" />
          <Input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={labels.searchPlaceholder}
            className="h-10 pl-10 pr-3 text-sm"
          />
        </label>
        <span className="text-xs text-[color:var(--muted-foreground)]">
          {labels.selectedCount(selectedCount)}
        </span>
        <Button size="sm" variant="outline" onClick={onToggleVisibleSelection} className="h-9">
          {allVisibleSelected ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
          {allVisibleSelected ? labels.unselectVisible : labels.selectVisible}
        </Button>
        <Button size="sm" variant="destructive" disabled={selectedCount === 0} onClick={onDeleteSelected}>
          <Trash2 className="h-3.5 w-3.5" />
          {labels.deleteSelected}
        </Button>
      </div>
    </div>
  );
}

export function TasksTableCard({
  labels,
  tasksLoading,
  visibleTasks,
  filteredTasksLength,
  selectedIds,
  allVisibleSelected,
  connections,
  scripts,
  latestRunMap,
  dateFormatter,
  currentPage,
  totalPages,
  paginationEnabled,
  onToggleVisibleSelection,
  onToggleTaskSelection,
  onToggleTaskEnabled,
  onRunNow,
  onEditTask,
  onDeleteTask,
  onPrevPage,
  onNextPage,
}: {
  labels: TaskPageLabels;
  tasksLoading: boolean;
  visibleTasks: TaskRecord[];
  filteredTasksLength: number;
  selectedIds: Set<string>;
  allVisibleSelected: boolean;
  connections: Map<string, ConnectionOption>;
  scripts: ScriptOption[];
  latestRunMap: Map<string, { status: string; createdAt: number }>;
  dateFormatter: Intl.DateTimeFormat;
  currentPage: number;
  totalPages: number;
  paginationEnabled: boolean;
  onToggleVisibleSelection: () => void;
  onToggleTaskSelection: (id: string) => void;
  onToggleTaskEnabled: (task: TaskRecord) => void;
  onRunNow: (taskId: string) => void;
  onEditTask: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}) {
  const { t } = useI18n();

  return (
    <div className="app-surface-dense app-tech-panel rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[1150px]">
          <div className="grid grid-cols-[42px_minmax(180px,1.1fr)_minmax(200px,1.2fr)_minmax(300px,2fr)_140px_140px_154px_172px] items-center gap-2 border-b border-[color:var(--app-panel-border)] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
            <button
              type="button"
              onClick={onToggleVisibleSelection}
              className="app-surface-dense inline-flex h-6 w-6 items-center justify-center rounded border-[color:var(--theme-border)] text-[color:var(--theme-text-primary)] transition-colors hover:bg-[color:var(--theme-bg-hover)]"
              aria-label={labels.selectVisible}
            >
              {allVisibleSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
            </button>
            <span>{labels.nameCol}</span>
            <span>{labels.connectionCol}</span>
            <span>{labels.stepsCol}</span>
            <span>{labels.scheduleCol}</span>
            <span>{labels.statusCol}</span>
            <span>{labels.lastRunCol}</span>
            <span>{labels.updatedCol}</span>
            <span className="text-right">{labels.actionsCol}</span>
          </div>
          {visibleTasks.map((task) => {
            const selected = selectedIds.has(task.id);
            const connection = connections.get(task.connectionId);
            const flowText = describeTaskSteps(task, scripts, t);
            const latestRun = latestRunMap.get(task.id);
            return (
              <div
                key={task.id}
                className={cn(
                  "app-tech-row grid grid-cols-[42px_minmax(180px,1.1fr)_minmax(200px,1.2fr)_minmax(300px,2fr)_140px_140px_154px_172px] items-center gap-2 border-b px-3 py-2 text-sm last:border-b-0",
                  "border-[color:var(--app-panel-border)] transition-colors",
                  selected ? "bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)]" : "hover:bg-[color:var(--theme-bg-tertiary)]",
                )}
              >
                <button
                  type="button"
                  onClick={() => onToggleTaskSelection(task.id)}
                  className="app-surface-dense inline-flex h-6 w-6 items-center justify-center rounded border-[color:var(--theme-border)] text-[color:var(--theme-text-primary)] transition-colors hover:bg-[color:var(--theme-bg-hover)]"
                  aria-label={labels.selectVisible}
                >
                  {selected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                </button>
                <p className="truncate font-semibold">{task.name}</p>
                <p className="truncate text-xs text-[color:var(--muted-foreground)]">
                  {connection
                    ? `${connection.name} (${connection.protocol.toUpperCase()} ${connection.host}:${connection.port})`
                    : labels.unknownConnection}
                </p>
                <p className="truncate text-xs text-[color:var(--muted-foreground)]">{flowText}</p>
                <p className="truncate font-mono text-xs text-[color:var(--muted-foreground)]">{task.cronExpression}</p>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={() => onToggleTaskEnabled(task)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onToggleTaskEnabled(task);
                    }
                  }}
                  className={cn(
                    "inline-flex w-fit cursor-pointer rounded-full border px-2 py-0.5 text-xs transition-transform hover:-translate-y-0.5",
                    task.enabled
                      ? "border-[color:color-mix(in_srgb,var(--theme-success)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]"
                      : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]",
                  )}
                >
                  {task.enabled ? labels.statusOn : labels.statusOff}
                </span>
                <div className="truncate text-xs text-[color:var(--muted-foreground)]">
                  {latestRun ? (
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5",
                        latestRun.status === "completed"
                          ? "border-[color:color-mix(in_srgb,var(--theme-success)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]"
                          : latestRun.status === "failed" || latestRun.status === "stepFailed"
                            ? "border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-error)]"
                            : "border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-warning)]",
                      )}
                    >
                      {latestRun.status}
                    </span>
                  ) : (
                    "-"
                  )}
                </div>
                <p className="truncate text-xs text-[color:var(--muted-foreground)]">
                  {dateFormatter.format(new Date(task.updatedAt))}
                </p>
                <div className="flex items-center justify-end gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => onRunNow(task.id)} className="h-8 px-2">
                    <Play className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => onEditTask(task)} className="h-8 px-2">
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => onDeleteTask(task)} className="h-8 px-2">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
          {filteredTasksLength === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm">{tasksLoading ? "Loading tasks..." : labels.noTask}</p>
              <p className="mt-1 text-xs text-[color:var(--muted-foreground)]">
                {tasksLoading ? "Syncing scheduler definitions from backend." : labels.noTaskHint}
              </p>
            </div>
          ) : null}
        </div>
      </div>
      {paginationEnabled ? (
        <div className="flex items-center justify-between border-t border-[color:var(--app-panel-border)] px-3 py-2 text-xs text-[color:var(--muted-foreground)]">
          <Button size="sm" variant="outline" className="h-8" disabled={currentPage <= 1} onClick={onPrevPage}>
            Prev
          </Button>
          <span>Page {currentPage} / {totalPages}</span>
          <Button size="sm" variant="outline" className="h-8" disabled={currentPage >= totalPages} onClick={onNextPage}>
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function TasksRuntimeEventsCard({
  labels,
  runtimeEvents,
  dateFormatter,
}: {
  labels: TaskPageLabels;
  runtimeEvents: Array<{
    taskId: string;
    taskName: string;
    status: string;
    message: string;
    createdAt: number;
  }>;
  dateFormatter: Intl.DateTimeFormat;
}) {
  return (
    <div className="app-surface-card app-tech-panel rounded-xl p-3">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <AlarmClock className="h-4 w-4" />
        {labels.runtimeEvents}
      </div>
      <div className="space-y-2 text-xs">
        {runtimeEvents.length > 0 ? (
          runtimeEvents.map((event, index) => (
            <div key={`${event.taskId}-${event.status}-${index}`} className="app-surface-card rounded-lg px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-[color:var(--foreground)]">{event.taskName}</span>
                <span className="text-[color:var(--muted-foreground)]">
                  {event.status} · {dateFormatter.format(new Date(event.createdAt))}
                </span>
              </div>
              <div className="mt-1 text-[color:var(--muted-foreground)]">{event.message || "-"}</div>
            </div>
          ))
        ) : (
          <div className="text-[color:var(--muted-foreground)]">No runtime events yet.</div>
        )}
      </div>
    </div>
  );
}
