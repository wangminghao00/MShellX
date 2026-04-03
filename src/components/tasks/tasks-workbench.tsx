"use client";

import type { MouseEvent } from "react";
import { AlarmClock, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { Switch } from "@components/ui/switch";
import { cn } from "@utils/cn";
import type { TaskRecord } from "@models/tasks/task-model";

type TaskWorkbenchLabels = {
  title: string;
  subtitle: string;
  editTask: string;
  searchPlaceholder: string;
  selectedCount: (count: number) => string;
  tasksBadge: (count: number) => string;
  enabledBadge: (count: number) => string;
  listTitle: string;
  listDesc: string;
  deleteSelected: string;
  newTask: string;
  runNow: string;
  statusOn: string;
  statusOff: string;
  noTask: string;
  noTaskHint: string;
  nameCol: string;
  scheduleCol: string;
  updatedCol: string;
  lastRunCol: string;
  statusCol: string;
  validateSchedulableConnection: string;
  pagePrev: string;
  pageNext: string;
  pageIndicator: (current: number, total: number) => string;
};

export type TaskWorkbenchRow = {
  task: TaskRecord;
  scheduleLabel: string;
  latestRunLabel: string;
  updatedLabel: string;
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
  onToggleTaskEnabled: (task: TaskRecord) => void;
  onDeleteSelected: () => void;
  onOpenCreateDialog: () => void;
  onOpenContextMenu: (
    event: MouseEvent<HTMLDivElement>,
    task: TaskRecord,
  ) => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
};

const TASK_LIST_GRID =
  "grid-cols-[40px_minmax(180px,1.35fr)_minmax(168px,1.05fr)_minmax(144px,0.95fr)_minmax(144px,0.95fr)_minmax(104px,0.7fr)]";

function RowCheckbox({
  checked,
  onToggle,
}: {
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_84%,transparent)] transition-colors hover:bg-[color:var(--theme-bg-hover)]"
      aria-pressed={checked}
    >
      <span
        className={cn(
          "h-2.5 w-2.5 rounded-sm transition-colors",
          checked ? "bg-[color:var(--theme-accent-primary)]" : "bg-transparent",
        )}
      />
    </button>
  );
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
  onToggleTaskEnabled,
  onDeleteSelected,
  onOpenCreateDialog,
  onOpenContextMenu,
  onPreviousPage,
  onNextPage,
}: TasksWorkbenchProps) {
  return (
    <aside className="h-full min-h-0 overflow-hidden border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_38%,transparent)]">
      <div className="flex h-full min-h-0 flex-col">
        <section className="border-b border-[color:var(--theme-border-primary)] px-4 py-3">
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
            </div>
            <div className="flex shrink-0 items-center gap-2 text-[11px] text-[color:var(--theme-text-secondary)]">
              <span>{labels.tasksBadge(tasksCount)}</span>
              <span>·</span>
              <span>{labels.enabledBadge(enabledCount)}</span>
            </div>
          </div>
        </section>

        <section className="border-b border-[color:var(--theme-border-primary)] px-4 py-3">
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

          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={onOpenCreateDialog} className="h-9">
              <Plus className="h-4 w-4" />
              {labels.newTask}
            </Button>
          </div>
        </section>

        <section className="flex items-center justify-end border-b border-[color:var(--theme-border-primary)] px-4 py-2">
          <span className="shrink-0 text-[11px] text-[color:var(--theme-text-secondary)]">
            {labels.selectedCount(checkedCount)}
          </span>
        </section>

        <section className="min-h-0 flex flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-auto">
            <div className="mx-auto w-full min-w-[860px] max-w-[1160px]">
              <div
                className={cn(
                  "sticky top-0 z-10 grid items-center gap-3 border-b border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_58%,transparent)] px-4 py-3 text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-tertiary)]",
                  TASK_LIST_GRID,
                )}
              >
                <span />
                <span>{labels.nameCol}</span>
                <span className="text-center">{labels.scheduleCol}</span>
                <span className="text-center">{labels.updatedCol}</span>
                <span className="text-center">{labels.lastRunCol}</span>
                <span className="text-center">{labels.statusCol}</span>
              </div>

              {rows.length > 0 ? (
                rows.map((row) => {
                  const selected = row.task.id === selectedTaskId;
                  const checked = checkedSet.has(row.task.id);

                  return (
                    <div
                      key={row.task.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectTask(row.task.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelectTask(row.task.id);
                        }
                      }}
                      onContextMenu={(event) => onOpenContextMenu(event, row.task)}
                      className={cn(
                        "grid cursor-pointer items-center gap-3 border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_62%,transparent)] px-4 py-3.5 transition-colors",
                        TASK_LIST_GRID,
                        selected
                          ? "bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,transparent)]"
                          : "hover:bg-[color:var(--theme-bg-hover)]",
                      )}
                    >
                      <div className="flex items-center justify-center">
                        <RowCheckbox
                          checked={checked}
                          onToggle={() => onToggleTaskSelection(row.task.id)}
                        />
                      </div>

                      <div className="flex min-w-0 items-center">
                        <div className="truncate text-sm font-semibold text-[color:var(--theme-text-primary)]">
                          {row.task.name}
                        </div>
                      </div>

                      <div className="flex min-w-0 items-center justify-center pt-0.5">
                        <span className="inline-flex max-w-full rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 py-2 text-xs text-[color:var(--theme-text-primary)]">
                          <span className="truncate">
                            {row.scheduleLabel}
                          </span>
                        </span>
                      </div>

                      <div className="flex min-w-0 items-center justify-center pt-0.5">
                        <div className="truncate text-center text-sm tabular-nums text-[color:var(--theme-text-primary)]">
                          {row.updatedLabel}
                        </div>
                      </div>

                      <div className="flex min-w-0 items-center justify-center pt-0.5">
                        <div className="truncate text-center text-sm tabular-nums text-[color:var(--theme-text-primary)]">
                          {row.latestRunLabel}
                        </div>
                      </div>

                      <div className="flex items-center justify-center pt-0.5">
                        <div
                          className="flex items-center justify-center"
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                          title={
                            !row.schedulable && !row.task.enabled
                              ? labels.validateSchedulableConnection
                              : undefined
                          }
                        >
                          <Switch
                            checked={row.task.enabled}
                            disabled={!row.schedulable && !row.task.enabled}
                            onCheckedChange={() => onToggleTaskEnabled(row.task)}
                            className={cn(
                              row.task.enabled
                                ? "bg-[color:var(--theme-success)]"
                                : "bg-[color:color-mix(in_srgb,var(--theme-bg-tertiary)_92%,transparent)]",
                            )}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="flex min-h-[20rem] items-center justify-center px-8 text-center">
                  <div>
                    <p className="text-base font-semibold text-[color:var(--theme-text-primary)]">
                      {labels.noTask}
                    </p>
                    <p className="mt-2 text-sm text-[color:var(--theme-text-secondary)]">
                      {labels.noTaskHint}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="border-t border-[color:var(--theme-border-primary)] px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {paginationEnabled ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={currentPage <= 1}
                      onClick={onPreviousPage}
                      className="h-8"
                    >
                      {labels.pagePrev}
                    </Button>
                    <span className="text-sm text-[color:var(--theme-text-secondary)]">
                      {labels.pageIndicator(currentPage, totalPages)}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={currentPage >= totalPages}
                      onClick={onNextPage}
                      className="h-8"
                    >
                      {labels.pageNext}
                    </Button>
                  </>
                ) : (
                  <span className="text-sm text-[color:var(--theme-text-secondary)]">
                    {labels.pageIndicator(currentPage, totalPages)}
                  </span>
                )}
              </div>
              <Button
                variant="destructive"
                onClick={onDeleteSelected}
                disabled={checkedCount === 0}
                className="h-9"
              >
                <Trash2 className="h-4 w-4" />
                {labels.deleteSelected}
              </Button>
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
}
