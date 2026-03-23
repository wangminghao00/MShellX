"use client";

import {
  AlarmClock,
  Edit3,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { cn } from "@utils/cn";
import type { TaskRecord } from "@models/tasks/task-model";

type TaskWorkbenchLabels = {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  selectedCount: (count: number) => string;
  tasksBadge: (count: number) => string;
  enabledBadge: (count: number) => string;
  listTitle: string;
  listDesc: string;
  deleteSelected: string;
  newTask: string;
  statusOn: string;
  statusOff: string;
  noTask: string;
  noTaskHint: string;
  validateSchedulableConnection: string;
  pagePrev: string;
  pageNext: string;
  pageIndicator: (current: number, total: number) => string;
};

export type TaskWorkbenchRow = {
  task: TaskRecord;
  connectionLabel: string;
  flowText: string;
  latestRunStatus: string | null;
  latestRunLabel: string;
  schedulable: boolean;
};

type TasksWorkbenchProps = {
  labels: TaskWorkbenchLabels;
  tasksCount: number;
  enabledCount: number;
  query: string;
  setQuery: (value: string) => void;
  rows: TaskWorkbenchRow[];
  selectedTaskId: string | null;
  checkedSet: Set<string>;
  checkedCount: number;
  paginationEnabled: boolean;
  currentPage: number;
  totalPages: number;
  onSelectTask: (taskId: string) => void;
  onToggleTaskSelection: (taskId: string) => void;
  onDeleteSelected: () => void;
  onOpenCreateDialog: () => void;
  onRunTask: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
  onToggleTaskEnabled: (task: TaskRecord) => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  detailsPanel: React.ReactNode;
};

function getRunStatusClass(status: string | null) {
  if (!status) {
    return "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]";
  }

  if (status === "completed") {
    return "border-[color:color-mix(in_srgb,var(--theme-success)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]";
  }

  if (status === "failed" || status === "stepFailed") {
    return "border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-error)]";
  }

  return "border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-warning)]";
}

export function TasksWorkbench({
  labels,
  tasksCount,
  enabledCount,
  query,
  setQuery,
  rows,
  selectedTaskId,
  checkedSet,
  checkedCount,
  paginationEnabled,
  currentPage,
  totalPages,
  onSelectTask,
  onToggleTaskSelection,
  onDeleteSelected,
  onOpenCreateDialog,
  onRunTask,
  onEditTask,
  onDeleteTask,
  onToggleTaskEnabled,
  onPreviousPage,
  onNextPage,
  detailsPanel,
}: TasksWorkbenchProps) {
  return (
    <div className="grid h-full min-h-0 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
      <aside className="app-surface-card min-h-0 rounded-[18px] p-2">
        <div className="flex h-full min-h-0 flex-col gap-3">
          <section className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_68%,transparent)] text-[color:var(--theme-accent-primary)]">
                <AlarmClock className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-[color:var(--theme-text-primary)]">
                  {labels.title}
                </div>
                <div className="mt-1 text-xs leading-5 text-[color:var(--theme-text-secondary)]">
                  {labels.subtitle}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                    {labels.tasksBadge(tasksCount)}
                  </span>
                  <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                    {labels.enabledBadge(enabledCount)}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--theme-text-tertiary)]" />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={labels.searchPlaceholder}
                className="h-10 border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] pl-10"
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              <Button onClick={onOpenCreateDialog} className="h-10">
                <Plus className="h-4 w-4" />
                {labels.newTask}
              </Button>
            </div>
          </section>

          <section className="flex min-h-0 flex-1 flex-col rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)]">
            <div className="flex items-center justify-between border-b border-[color:var(--theme-border-primary)] px-3 py-2.5">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                  {labels.listTitle}
                </div>
                <div className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
                  {labels.listDesc}
                </div>
              </div>
              <span className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                {labels.selectedCount(checkedCount)}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-auto">
              {rows.length > 0 ? (
                <div className="space-y-1.5 p-2">
                  {rows.map((row) => {
                    const selected = row.task.id === selectedTaskId;
                    const checked = checkedSet.has(row.task.id);
                    return (
                      <div
                        key={row.task.id}
                        className={cn(
                          "app-interactive-surface rounded-[14px] border px-3 py-3 transition-colors",
                          selected
                            ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_32%,var(--theme-border-primary)_68%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)]"
                            : "border-[color:var(--theme-border-primary)] hover:bg-[color:var(--theme-bg-hover)]",
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => onToggleTaskSelection(row.task.id)}
                            className="app-surface-dense mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border-[color:var(--theme-border)] text-[color:var(--theme-text-primary)] transition-colors hover:bg-[color:var(--theme-bg-hover)]"
                            aria-label={labels.selectedCount(1)}
                          >
                            <span
                              className={cn(
                                "h-3.5 w-3.5 rounded-sm border border-[color:var(--theme-border-primary)]",
                                checked
                                  ? "bg-[color:var(--theme-accent-primary)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--theme-accent-primary)_36%,transparent)]"
                                  : "bg-transparent",
                              )}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectTask(row.task.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-2">
                              <div className="truncate text-sm font-semibold text-[color:var(--theme-text-primary)]">
                                {row.task.name}
                              </div>
                              <span
                                role="button"
                                tabIndex={0}
                                onClick={(event) => {
                                  if (!row.schedulable && !row.task.enabled) {
                                    return;
                                  }
                                  event.stopPropagation();
                                  void onToggleTaskEnabled(row.task);
                                }}
                                onKeyDown={(event) => {
                                  if (!row.schedulable && !row.task.enabled) {
                                    return;
                                  }
                                  if (event.key === "Enter" || event.key === " ") {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    void onToggleTaskEnabled(row.task);
                                  }
                                }}
                                className={cn(
                                  "inline-flex cursor-pointer rounded-full border px-2 py-0.5 text-[11px] transition-transform hover:-translate-y-0.5",
                                  row.task.enabled
                                    ? "border-[color:color-mix(in_srgb,var(--theme-success)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]"
                                    : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]",
                                  !row.schedulable && !row.task.enabled
                                    ? "cursor-not-allowed opacity-60 hover:translate-y-0"
                                    : "",
                                )}
                                title={
                                  !row.schedulable && !row.task.enabled
                                    ? labels.validateSchedulableConnection
                                    : undefined
                                }
                              >
                                {row.task.enabled ? labels.statusOn : labels.statusOff}
                              </span>
                            </div>
                            <div className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
                              {row.connectionLabel}
                            </div>
                            <div className="mt-1 truncate text-xs text-[color:var(--theme-text-secondary)]">
                              {row.flowText}
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[color:var(--theme-text-secondary)]">
                              <span className="font-mono">{row.task.cronExpression}</span>
                              <span
                                className={cn(
                                  "inline-flex rounded-full border px-2 py-0.5",
                                  getRunStatusClass(row.latestRunStatus),
                                )}
                              >
                                {row.latestRunLabel}
                              </span>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onRunTask(row.task)}
                              className="h-8 px-2"
                              disabled={!row.schedulable}
                              title={
                                !row.schedulable
                                  ? labels.validateSchedulableConnection
                                  : undefined
                              }
                            >
                              <Play className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onEditTask(row.task)}
                              className="h-8 px-2"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => onDeleteTask(row.task)}
                              className="h-8 px-2"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center">
                  <p className="text-sm text-[color:var(--theme-text-primary)]">{labels.noTask}</p>
                  <p className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
                    {labels.noTaskHint}
                  </p>
                </div>
              )}
            </div>

            {paginationEnabled ? (
              <div className="flex items-center justify-between border-t border-[color:var(--theme-border-primary)] px-3 py-2 text-xs text-[color:var(--theme-text-secondary)]">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={currentPage <= 1}
                  onClick={onPreviousPage}
                >
                  {labels.pagePrev}
                </Button>
                <span>
                  {labels.pageIndicator(currentPage, totalPages)}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={currentPage >= totalPages}
                  onClick={onNextPage}
                >
                  {labels.pageNext}
                </Button>
              </div>
            ) : null}
          </section>

          <section className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_64%,transparent)] p-2.5">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="destructive"
                disabled={checkedCount === 0}
                onClick={onDeleteSelected}
                className="ml-auto h-10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {labels.deleteSelected}
              </Button>
            </div>
          </section>
        </div>
      </aside>

      <section className="min-h-0">{detailsPanel}</section>
    </div>
  );
}
