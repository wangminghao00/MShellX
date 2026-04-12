"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "@components/ui/notify";
import {
  TaskDetailsPanel,
  type TaskDetailsTab,
} from "@components/tasks/task-details-panel";
import { TasksWorkbench, type TaskWorkbenchRow } from "@components/tasks/tasks-workbench";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useI18n } from "@hooks/app/use-i18n";
import { useScheduler } from "@hooks/tasks/use-scheduler";
import type { TranslateFn } from "@i18n/messages";
import type { ScriptRecord } from "@models/scripts/script-model";
import {
  assignTaskStepIds,
  createDefaultTaskDraft,
  createDefaultTaskSchedule,
  createId,
  createStep,
  getTaskSchedulePreview,
  normalizeTaskDraft,
  type TaskScheduleValidationErrorCode,
} from "@models/tasks/task-helpers";
import type { TaskEventFilter } from "@models/tasks/task-event-diagnostics";
import type {
  ConnectionOption,
  ScriptOption,
  TaskCondition,
  TaskDraft,
  TaskRecord,
  TaskRuntimeEvent,
} from "@models/tasks/task-model";
import { isSchedulableConnectionOption } from "@models/tasks/task-model";
import { getTaskPageLabels } from "@models/tasks/task-page-labels";
import { formatTaskSchedule, mapSchedulerTaskToRecord } from "@models/tasks/task-page-utils";
import { SCRIPTS_CHANGED_EVENT } from "@services/api/scripts";
import {
  bootstrapTaskPageData,
  loadTaskScriptData,
  syncTaskRecordToScheduler,
} from "@services/tasks/task-page-api";

const TaskContextMenu = dynamic(
  () => import("@components/tasks/task-context-menu").then((mod) => mod.TaskContextMenu),
  { ssr: false, loading: () => null },
);

const TaskEditorDialog = dynamic(
  () => import("@components/tasks/task-editor-dialog").then((mod) => mod.TaskEditorDialog),
  { ssr: false, loading: () => null },
);

const PAGE_SIZE = 50;
const MAX_RUNTIME_EVENTS = 200;

function getTaskEventKey(event: TaskRuntimeEvent) {
  return `${event.taskId}:${event.createdAt}:${event.status}:${event.message}`;
}

function mergeTaskEvents(
  incoming: TaskRuntimeEvent[],
  current: TaskRuntimeEvent[],
) {
  const seen = new Set<string>();
  const merged: TaskRuntimeEvent[] = [];

  for (const event of [...incoming, ...current]) {
    const key = getTaskEventKey(event);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(event);
  }

  merged.sort((left, right) => right.createdAt - left.createdAt);
  return merged.slice(0, MAX_RUNTIME_EVENTS);
}

function sortTasks(items: TaskRecord[]) {
  return [...items].sort((left, right) => right.updatedAt - left.updatedAt);
}

export default function TasksPage() {
  const { t, locale } = useI18n();
  const { confirm } = useAppDialog();
  const { events, upsertTask, removeTask, runNow, listRuns, listTasks } = useScheduler();

  const [connections, setConnections] = useState<ConnectionOption[]>([]);
  const [scripts, setScripts] = useState<ScriptOption[]>([]);
  const [scriptRecords, setScriptRecords] = useState<ScriptRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [runtimeEvents, setRuntimeEvents] = useState<TaskRuntimeEvent[]>([]);
  const [selectedTaskEvents, setSelectedTaskEvents] = useState<TaskRuntimeEvent[]>([]);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<TaskDraft>({
    name: "",
    connectionId: "",
    schedule: createDefaultTaskSchedule(),
    maxRetries: 3,
    retryDelaySeconds: 5,
    enabled: true,
    steps: [],
  });
  const [detailsTab, setDetailsTab] = useState<TaskDetailsTab>("overview");
  const [eventFilter, setEventFilter] = useState<TaskEventFilter>("all");
  const [eventQuery, setEventQuery] = useState("");
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    taskId: string | null;
  }>({
    open: false,
    x: 0,
    y: 0,
    taskId: null,
  });

  const labels = useMemo(() => getTaskPageLabels(t), [t]);
  const rawScriptMap = useMemo(
    () => new Map(scriptRecords.map((script) => [script.id, script])),
    [scriptRecords],
  );
  const connectionMap = useMemo(
    () => new Map(connections.map((item) => [item.id, item])),
    [connections],
  );
  const scriptOptionMap = useMemo(
    () => new Map(scripts.map((item) => [item.id, item])),
    [scripts],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const schedulableConnections = useMemo(
    () => connections.filter(isSchedulableConnectionOption),
    [connections],
  );
  const contextMenuTask = useMemo(
    () => (contextMenu.taskId ? tasks.find((task) => task.id === contextMenu.taskId) ?? null : null),
    [contextMenu.taskId, tasks],
  );
  const contextMenuSchedulable = contextMenuTask
    ? connectionMap.get(contextMenuTask.connectionId)?.schedulable ?? false
    : false;

  const closeContextMenu = useCallback(() => {
    setContextMenu((prev) =>
      prev.open
        ? {
            open: false,
            x: 0,
            y: 0,
            taskId: null,
          }
        : prev,
    );
  }, []);

  const reloadScriptsData = useCallback(async () => {
    const next = await loadTaskScriptData();
    setScriptRecords(next.records);
    setScripts(next.options);
  }, []);

  const reloadTasksFromBackend = useCallback(async () => {
    const items = await listTasks();
    setTasks(sortTasks(items.map(mapSchedulerTaskToRecord)));
  }, [listTasks]);

  const syncTaskToScheduler = useCallback(
    async (task: TaskRecord) => {
      await syncTaskRecordToScheduler(task, upsertTask);
    },
    [upsertTask],
  );

  useEffect(() => {
    if (events.length === 0) {
      return;
    }
    setRuntimeEvents((prev) => mergeTaskEvents(events, prev));
  }, [events]);

  useEffect(() => {
    if (!selectedTaskId || events.length === 0) {
      return;
    }
    const matched = events.filter((event) => event.taskId === selectedTaskId);
    if (matched.length === 0) {
      return;
    }
    setSelectedTaskEvents((prev) => mergeTaskEvents(matched, prev));
  }, [events, selectedTaskId]);

  useEffect(() => {
    let disposed = false;

    const bootstrap = async () => {
      try {
        const data = await bootstrapTaskPageData({
          listRuns,
          listTasks,
        });
        if (disposed) {
          return;
        }

        setConnections(data.connections);
        setScriptRecords(data.scriptRecords);
        setScripts(data.scripts);
        setTasks(sortTasks(data.tasks));
        setRuntimeEvents(mergeTaskEvents(data.runtimeEvents, []));
      } catch (error) {
        if (disposed) {
          return;
        }
        setTasks([]);
        toast.error(error instanceof Error ? error.message : String(error));
      }
    };

    void bootstrap();

    const handleScriptsChanged = () => {
      void reloadScriptsData().catch((error) => {
        toast.error(error instanceof Error ? error.message : String(error));
      });
    };

    window.addEventListener(SCRIPTS_CHANGED_EVENT, handleScriptsChanged);
    return () => {
      disposed = true;
      window.removeEventListener(SCRIPTS_CHANGED_EVENT, handleScriptsChanged);
    };
  }, [listRuns, listTasks, reloadScriptsData]);

  useEffect(() => {
    const taskIdSet = new Set(tasks.map((task) => task.id));
    setSelectedIds((prev) => prev.filter((id) => taskIdSet.has(id)));
    setSelectedTaskId((prev) => {
      if (prev && taskIdSet.has(prev)) {
        return prev;
      }
      return tasks[0]?.id ?? null;
    });
  }, [tasks]);

  useEffect(() => {
    if (contextMenu.taskId && !tasks.some((task) => task.id === contextMenu.taskId)) {
      closeContextMenu();
    }
  }, [closeContextMenu, contextMenu.taskId, tasks]);

  useEffect(() => {
    setPage(1);
  }, [query, tasks.length]);

  useEffect(() => {
    const totalPages = Math.max(
      1,
      Math.ceil(
        filteredTasksLength(tasks, query, connectionMap, scriptOptionMap, t) / PAGE_SIZE,
      ),
    );
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [connectionMap, page, query, scriptOptionMap, t, tasks]);

  useEffect(() => {
    if (!selectedTaskId) {
      setSelectedTaskEvents([]);
      return;
    }

    setEventFilter("all");
    setEventQuery("");
    setShowAllEvents(false);
    setSelectedTaskEvents([]);
    setDetailsTab("overview");

    let disposed = false;
    void listRuns(selectedTaskId)
      .then((items) => {
        if (disposed) {
          return;
        }
        setSelectedTaskEvents(mergeTaskEvents(items, []));
      })
      .catch((error) => {
        if (disposed) {
          return;
        }
        setSelectedTaskEvents([]);
        toast.error(error instanceof Error ? error.message : String(error));
      });

    return () => {
      disposed = true;
    };
  }, [listRuns, selectedTaskId]);

  const resetDraft = useCallback(() => {
    const defaultConnection = schedulableConnections[0]?.id ?? "";
    const defaultScript = scripts[0]?.id ?? "";
    setDraft(createDefaultTaskDraft(defaultConnection, defaultScript));
    setEditingId(null);
  }, [schedulableConnections, scripts]);

  const normalizeDraftSteps = useCallback(
    (steps: TaskDraft["steps"]) =>
      steps.map((step, index) => ({
        ...step,
        condition: index === 0 ? "always" : step.condition,
      })),
    [],
  );

  const openCreateDialog = useCallback(() => {
    if (connections.length === 0) {
      toast.info(labels.noConnectionAvailable);
      return;
    }
    if (schedulableConnections.length === 0) {
      toast.info(labels.noSchedulableConnectionAvailable);
      return;
    }
    if (scripts.length === 0) {
      toast.info(labels.noScriptAvailable);
      return;
    }
    resetDraft();
    setDialogOpen(true);
  }, [
    connections.length,
    labels.noConnectionAvailable,
    labels.noSchedulableConnectionAvailable,
    labels.noScriptAvailable,
    resetDraft,
    schedulableConnections.length,
    scripts.length,
  ]);

  const openEditDialog = useCallback((task: TaskRecord) => {
    closeContextMenu();
    setEditingId(task.id);
    setDraft({
      name: task.name,
      connectionId: task.connectionId,
      schedule: task.schedule,
      maxRetries: task.maxRetries,
      retryDelaySeconds: task.retryDelaySeconds,
      enabled: task.enabled,
      steps: task.steps.map((step, index) => ({
        ...step,
        condition: index === 0 ? "always" : step.condition,
      })),
    });
    setDialogOpen(true);
  }, [closeContextMenu]);

  const runTaskNow = useCallback(
    async (task: TaskRecord) => {
      closeContextMenu();
      try {
        await runNow(task.id);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      }
    },
    [closeContextMenu, runNow],
  );

  const toggleTaskSelection = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const toggleTaskEnabled = useCallback(
    async (task: TaskRecord) => {
      closeContextMenu();
      const nextTask: TaskRecord = {
        ...task,
        enabled: !task.enabled,
        updatedAt: Date.now(),
      };
      const previousTasks = tasks;
      setTasks((prev) => sortTasks(prev.map((item) => (item.id === task.id ? nextTask : item))));
      try {
        await syncTaskToScheduler(nextTask);
        await reloadTasksFromBackend();
        toast.success(nextTask.enabled ? labels.toggledOn : labels.toggledOff);
      } catch (error) {
        setTasks(previousTasks);
        throw error;
      }
    },
    [closeContextMenu, labels.toggledOff, labels.toggledOn, reloadTasksFromBackend, syncTaskToScheduler, tasks],
  );

  const deleteTask = useCallback(
    async (task: TaskRecord) => {
      closeContextMenu();
      const confirmed = await confirm({
        title: labels.deleteDialogTitle,
        message: labels.deleteConfirm(task.name),
        confirmText: t("workspaceFiles.deleteConfirmText"),
        cancelText: t("common.cancel"),
        destructive: true,
      });
      if (!confirmed) {
        return;
      }

      const previousTasks = tasks;
      const previousSelectedIds = selectedIds;
      const previousSelectedTaskId = selectedTaskId;

      setTasks((prev) => prev.filter((item) => item.id !== task.id));
      setSelectedIds((prev) => prev.filter((id) => id !== task.id));
      if (selectedTaskId === task.id) {
        setSelectedTaskId(null);
      }

      try {
        await removeTask(task.id);
        await reloadTasksFromBackend();
        toast.success(labels.deleted);
      } catch (error) {
        try {
          await reloadTasksFromBackend();
        } catch {
          setTasks(previousTasks);
          setSelectedIds(previousSelectedIds);
          setSelectedTaskId(previousSelectedTaskId);
        }
        toast.error(error instanceof Error ? error.message : String(error));
      }
    },
    [
      confirm,
      labels.deleteConfirm,
      labels.deleteDialogTitle,
      labels.deleted,
      reloadTasksFromBackend,
      removeTask,
      selectedIds,
      selectedTaskId,
      t,
      tasks,
      closeContextMenu,
    ],
  );

  const deleteSelectedTasks = useCallback(async () => {
    if (selectedIds.length === 0) {
      return;
    }

    const confirmed = await confirm({
      title: labels.deleteSelectedDialogTitle,
      message: labels.deleteSelectedConfirm(selectedIds.length),
      confirmText: t("workspaceFiles.deleteConfirmText"),
      cancelText: t("common.cancel"),
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    const selectedIdSet = new Set(selectedIds);
    const previousTasks = tasks;
    const previousSelectedIds = selectedIds;
    const previousSelectedTaskId = selectedTaskId;

    setTasks((prev) => prev.filter((task) => !selectedIdSet.has(task.id)));
    setSelectedIds([]);

    try {
      const results = await Promise.allSettled(selectedIds.map((id) => removeTask(id)));
      await reloadTasksFromBackend();
      const failure = results.find((result) => result.status === "rejected");
      if (failure?.status === "rejected") {
        throw failure.reason;
      }
      toast.success(labels.batchDeleted(selectedIds.length));
    } catch (error) {
      try {
        await reloadTasksFromBackend();
      } catch {
        setTasks(previousTasks);
        setSelectedIds(previousSelectedIds);
        setSelectedTaskId(previousSelectedTaskId);
      }
      toast.error(error instanceof Error ? error.message : String(error));
    }
  }, [
    confirm,
    labels.batchDeleted,
    labels.deleteSelectedConfirm,
    labels.deleteSelectedDialogTitle,
    reloadTasksFromBackend,
    removeTask,
    selectedIds,
    selectedTaskId,
    t,
    tasks,
  ]);

  const addStep = useCallback(() => {
    const fallbackScript = scripts[0]?.id ?? "";
    if (!fallbackScript) {
      toast.info(labels.noScriptAvailable);
      return;
    }

    setDraft((prev) => {
      const condition: TaskCondition = prev.steps.length === 0 ? "always" : "onSuccess";
      return {
        ...prev,
        steps: normalizeDraftSteps([...prev.steps, createStep(fallbackScript, condition)]),
      };
    });
  }, [labels.noScriptAvailable, normalizeDraftSteps, scripts]);

  const updateStep = useCallback((stepId: string, patch: Partial<TaskRecord["steps"][number]>) => {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((step) => (step.id === stepId ? { ...step, ...patch } : step)),
    }));
  }, []);

  const removeStep = useCallback(
    (stepId: string) => {
      setDraft((prev) => ({
        ...prev,
        steps: normalizeDraftSteps(prev.steps.filter((step) => step.id !== stepId)),
      }));
    },
    [normalizeDraftSteps],
  );

  const moveStep = useCallback(
    (index: number, direction: -1 | 1) => {
      setDraft((prev) => {
        const target = index + direction;
        if (target < 0 || target >= prev.steps.length) {
          return prev;
        }

        const next = [...prev.steps];
        const current = next[index];
        next[index] = next[target];
        next[target] = current;
        return { ...prev, steps: normalizeDraftSteps(next) };
      });
    },
    [normalizeDraftSteps],
  );

  const saveTask = useCallback(async () => {
    const scheduleValidation = getTaskSchedulePreview(draft.schedule);
    if (!scheduleValidation.valid) {
      toast.error(getTaskSchedulePreviewErrorMessage(scheduleValidation.errorCode, labels));
      return;
    }

    const normalized = normalizeTaskDraft(draft);
    if (!normalized.name) {
      toast.error(labels.validateName);
      return;
    }
    if (!normalized.connectionId) {
      toast.error(labels.validateConnection);
      return;
    }

    const selectedConnection = connectionMap.get(normalized.connectionId) ?? null;
    if (!selectedConnection) {
      toast.error(labels.validateConnection);
      return;
    }
    if (!selectedConnection.schedulable) {
      toast.error(labels.validateSchedulableConnection);
      return;
    }

    if (
      normalized.steps.length === 0 ||
      normalized.steps.some((step) => !step.scriptId || !rawScriptMap.has(step.scriptId))
    ) {
      toast.error(labels.validateScripts);
      return;
    }

    const now = Date.now();
    if (editingId) {
      const updatedSteps = assignTaskStepIds(editingId, normalized.steps).map((step, index) => ({
        ...step,
        condition: index === 0 ? "always" : step.condition,
      }));
      const updatedTask: TaskRecord = {
        id: editingId,
        ...normalized,
        steps: updatedSteps,
        createdAt: tasks.find((task) => task.id === editingId)?.createdAt ?? now,
        updatedAt: now,
      };
      const previousTasks = tasks;

      try {
        setTasks((prev) =>
          sortTasks(prev.map((task) => (task.id === editingId ? updatedTask : task))),
        );
        await syncTaskToScheduler(updatedTask);
        await reloadTasksFromBackend();
        toast.success(labels.updated);
        setDialogOpen(false);
      } catch (error) {
        setTasks(previousTasks);
        toast.error(error instanceof Error ? error.message : String(error));
      }
      return;
    }

    const createdTaskId = createId("task");
    const createdSteps = assignTaskStepIds(createdTaskId, normalized.steps).map((step, index) => ({
      ...step,
      condition: index === 0 ? "always" : step.condition,
    }));
    const createdTask: TaskRecord = {
      id: createdTaskId,
      ...normalized,
      steps: createdSteps,
      createdAt: now,
      updatedAt: now,
    };
    const previousTasks = tasks;
    const previousSelectedTaskId = selectedTaskId;

    try {
      setTasks((prev) => sortTasks([createdTask, ...prev]));
      setSelectedTaskId(createdTask.id);
      await syncTaskToScheduler(createdTask);
      await reloadTasksFromBackend();
      toast.success(labels.created);
      setDialogOpen(false);
    } catch (error) {
      setTasks(previousTasks);
      setSelectedTaskId(previousSelectedTaskId);
      toast.error(error instanceof Error ? error.message : String(error));
    }
  }, [
    connectionMap,
    draft,
    editingId,
    labels,
    labels.created,
    labels.updated,
    rawScriptMap,
    reloadTasksFromBackend,
    selectedTaskId,
    syncTaskToScheduler,
    tasks,
  ]);

  const filteredTasks = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return tasks;
    }

    return tasks.filter((task) => {
      const connectionName = connectionMap.get(task.connectionId)?.name ?? "";
      const scheduleLabel = formatTaskSchedule(task.schedule, t);
      const scriptNames = task.steps
        .map((step) => scriptOptionMap.get(step.scriptId)?.name ?? "")
        .join(" ");
      return (
        task.name.toLowerCase().includes(normalized) ||
        connectionName.toLowerCase().includes(normalized) ||
        scheduleLabel.toLowerCase().includes(normalized) ||
        scriptNames.toLowerCase().includes(normalized)
      );
    });
  }, [connectionMap, query, scriptOptionMap, t, tasks]);

  const paginationEnabled = filteredTasks.length > 100;
  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleTasks = paginationEnabled
    ? filteredTasks.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : filteredTasks;

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale],
  );

  const latestRunMap = useMemo(() => {
    const map = new Map<string, TaskRuntimeEvent>();
    for (const event of runtimeEvents) {
      const current = map.get(event.taskId);
      if (!current || event.createdAt > current.createdAt) {
        map.set(event.taskId, event);
      }
    }
    return map;
  }, [runtimeEvents]);

  const selectedTask =
    selectedTaskId !== null ? tasks.find((task) => task.id === selectedTaskId) ?? null : null;
  const selectedConnection = selectedTask
    ? connectionMap.get(selectedTask.connectionId) ?? null
    : null;
  const selectedLatestRun = selectedTask ? latestRunMap.get(selectedTask.id) ?? null : null;
  const selectedScriptItems = useMemo(
    () =>
      selectedTask
        ? selectedTask.steps.map((step, index) => ({
            step,
            index,
            script: rawScriptMap.get(step.scriptId) ?? null,
          }))
        : [],
    [rawScriptMap, selectedTask],
  );

  const draftConnection = useMemo(
    () => connectionMap.get(draft.connectionId) ?? null,
    [connectionMap, draft.connectionId],
  );

  const editorConnections = useMemo(() => {
    if (!draftConnection || draftConnection.schedulable) {
      return schedulableConnections;
    }
    return [
      draftConnection,
      ...schedulableConnections.filter((item) => item.id !== draftConnection.id),
    ];
  }, [draftConnection, schedulableConnections]);

  const editorScripts = useMemo(() => {
    const missingOptions = draft.steps
      .map((step) => step.scriptId)
      .filter((scriptId, index, items) => {
        return scriptId.length > 0 && !scriptOptionMap.has(scriptId) && items.indexOf(scriptId) === index;
      })
      .map((scriptId) => ({
        id: scriptId,
        name: `${t("taskDetails.unknownScript")} (${scriptId.slice(0, 8)})`,
        commandsCount: 0,
      }));

    return missingOptions.length > 0 ? [...missingOptions, ...scripts] : scripts;
  }, [draft.steps, scriptOptionMap, scripts, t]);

  const schedulePreview = useMemo(() => {
    const preview = getTaskSchedulePreview(draft.schedule);
    if (!preview.valid) {
      return {
        tone: "error" as const,
        message: getTaskSchedulePreviewErrorMessage(preview.errorCode, labels),
      };
    }

    const nextRunLabel = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(preview.nextRunAt!));

    return {
      tone: "info" as const,
      message: labels.schedulePreviewNextRun(nextRunLabel),
    };
  }, [draft.schedule, labels, locale]);

  const taskRows = useMemo<TaskWorkbenchRow[]>(
    () =>
      visibleTasks.map((task) => {
        const schedulable = connectionMap.get(task.connectionId)?.schedulable ?? false;
        const latestRun = latestRunMap.get(task.id);
        return {
          task,
          scheduleLabel: formatTaskSchedule(task.schedule, t),
          schedulable,
          latestRunLabel: latestRun
            ? dateFormatter.format(new Date(latestRun.createdAt))
            : "--",
          updatedLabel: dateFormatter.format(new Date(task.updatedAt)),
        };
      }),
    [
      connectionMap,
      dateFormatter,
      latestRunMap,
      t,
      visibleTasks,
    ],
  );

  const enabledCount = tasks.filter((task) => task.enabled).length;
  const editing = editingId !== null;

  return (
    <div className="h-full min-h-0">
      <div className="grid h-full min-h-0 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <section className="h-full min-h-0 min-w-0">
          <TasksWorkbench
            labels={labels}
            tasksCount={tasks.length}
            enabledCount={enabledCount}
            query={query}
            setQuery={setQuery}
            rows={taskRows}
            selectedTaskId={selectedTaskId}
            checkedSet={selectedSet}
            checkedCount={selectedIds.length}
            paginationEnabled={paginationEnabled}
            currentPage={currentPage}
            totalPages={totalPages}
            onSelectTask={setSelectedTaskId}
            onToggleTaskSelection={toggleTaskSelection}
            onToggleTaskEnabled={(task) =>
              void toggleTaskEnabled(task).catch((error) =>
                toast.error(error instanceof Error ? error.message : String(error)),
              )
            }
            onDeleteSelected={() => void deleteSelectedTasks()}
            onOpenCreateDialog={openCreateDialog}
            onOpenContextMenu={(event, task) => {
              event.preventDefault();
              event.stopPropagation();
              setSelectedTaskId(task.id);
              setContextMenu({
                open: true,
                x: event.clientX,
                y: event.clientY,
                taskId: task.id,
              });
            }}
            onPreviousPage={() => setPage((value) => Math.max(1, value - 1))}
            onNextPage={() => setPage((value) => Math.min(totalPages, value + 1))}
          />
        </section>

        <section className="h-full min-h-0 min-w-0">
          <TaskDetailsPanel
            locale={locale}
            t={t}
            activeTab={detailsTab}
            selectedTask={selectedTask}
            connection={selectedConnection}
            scriptItems={selectedScriptItems}
            latestRun={selectedLatestRun}
            recentEvents={selectedTaskEvents}
            eventFilter={eventFilter}
            eventQuery={eventQuery}
            showAllEvents={showAllEvents}
            onTabChange={setDetailsTab}
            onEventFilterChange={(value) => {
              setEventFilter(value);
              setShowAllEvents(false);
            }}
            onEventQueryChange={(value) => {
              setEventQuery(value);
              setShowAllEvents(false);
            }}
            onToggleShowAllEvents={() => setShowAllEvents((value) => !value)}
            onRunTask={(task) => void runTaskNow(task)}
            onEditTask={openEditDialog}
            onDeleteTask={(task) => void deleteTask(task)}
          />
        </section>
      </div>

      {contextMenu.open ? (
        <TaskContextMenu
          open
          x={contextMenu.x}
          y={contextMenu.y}
          task={contextMenuTask}
          schedulable={contextMenuSchedulable}
          labels={{
            runNow: labels.runNow,
            editTask: labels.editTask,
            enableAction: labels.enableAction,
            disableAction: labels.disableAction,
            deleteTask: labels.deleteDialogTitle,
            validateSchedulableConnection: labels.validateSchedulableConnection,
          }}
          onClose={closeContextMenu}
          onRunTask={(task) => void runTaskNow(task)}
          onEditTask={openEditDialog}
          onToggleTaskEnabled={(task) =>
            void toggleTaskEnabled(task).catch((error) =>
              toast.error(error instanceof Error ? error.message : String(error)),
            )
          }
          onDeleteTask={(task) => void deleteTask(task)}
        />
      ) : null}

      {dialogOpen ? (
        <TaskEditorDialog
          open
          editing={editing}
          labels={labels}
          draft={draft}
          scheduleFeedback={schedulePreview}
          connections={editorConnections}
          scripts={editorScripts}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) {
              resetDraft();
            }
          }}
          onDraftChange={(updater) => setDraft((prev) => updater(prev))}
          onAddStep={addStep}
          onMoveStep={moveStep}
          onRemoveStep={removeStep}
          onUpdateStep={updateStep}
          onSave={saveTask}
        />
      ) : null}
    </div>
  );
}

function getTaskSchedulePreviewErrorMessage(
  errorCode: TaskScheduleValidationErrorCode | null,
  labels: ReturnType<typeof getTaskPageLabels>,
) {
  switch (errorCode) {
    case "minutesRange":
      return labels.validateScheduleMinutesRange;
    case "hoursRange":
      return labels.validateScheduleHoursRange;
    case "minuteOfHourRange":
      return labels.validateScheduleMinuteOfHourRange;
    case "dailyHourRange":
      return labels.validateScheduleDailyHourRange;
    case "dailyMinuteRange":
      return labels.validateScheduleDailyMinuteRange;
    case "resolveNextRun":
      return labels.validateScheduleResolveNextRun;
    default:
      return labels.validateSchedule;
  }
}

function filteredTasksLength(
  tasks: TaskRecord[],
  query: string,
  connectionMap: Map<string, ConnectionOption>,
  scriptOptionMap: Map<string, ScriptOption>,
  t: TranslateFn,
) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return tasks.length;
  }

  return tasks.filter((task) => {
    const connectionName = connectionMap.get(task.connectionId)?.name ?? "";
    const scheduleLabel = formatTaskSchedule(task.schedule, t);
    const scriptNames = task.steps
      .map((step) => scriptOptionMap.get(step.scriptId)?.name ?? "")
      .join(" ");
    return (
      task.name.toLowerCase().includes(normalized) ||
      connectionName.toLowerCase().includes(normalized) ||
      scheduleLabel.toLowerCase().includes(normalized) ||
      scriptNames.toLowerCase().includes(normalized)
    );
  }).length;
}
