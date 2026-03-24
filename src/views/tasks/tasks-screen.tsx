"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@hooks/app/use-i18n";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { useScheduler } from "@hooks/tasks/use-scheduler";
import type { ScriptRecord } from "@models/scripts/script-model";
import { getTaskPageLabels } from "@models/tasks/task-page-labels";
import { SCRIPTS_CHANGED_EVENT } from "@services/api/scripts";
import {
  createDefaultTaskDraft,
  createId,
  createStep,
  getTaskSchedulePreview,
  normalizeTaskDraft,
} from "@models/tasks/task-helpers";
import { bootstrapTaskPageData, loadTaskScriptData, syncTaskRecordToScheduler } from "@services/tasks/task-page-api";
import { describeTaskSteps, mapSchedulerTaskToRecord } from "@models/tasks/task-page-utils";
import { TaskEditorDialog } from "@components/tasks/task-editor-dialog";
import { TasksWorkbench, type TaskWorkbenchRow } from "@components/tasks/tasks-workbench";
import { TaskDetailsPanel } from "@components/tasks/task-details-panel";
import type { ConnectionOption, ScriptOption, TaskCondition, TaskDraft, TaskRecord } from "@models/tasks/task-model";
import { isSchedulableConnectionOption } from "@models/tasks/task-model";

type TasksScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

export default function TasksPage({ active = true }: TasksScreenProps) {
  const { t, locale, isEnglish } = useI18n();
  const { confirm } = useAppDialog();
  const { events, upsertTask, removeTask, runNow, listRuns, listTasks } = useScheduler(active);
  const [connections, setConnections] = useState<ConnectionOption[]>([]);
  const [scripts, setScripts] = useState<ScriptOption[]>([]);
  const [scriptRecords, setScriptRecords] = useState<ScriptRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<TaskDraft>({
    name: "",
    connectionId: "",
    cronExpression: "0 * * * *",
    enabled: true,
    steps: [],
  });
  const [runtimeEvents, setRuntimeEvents] = useState(events);

  const labels = useMemo(() => getTaskPageLabels(t), [t]);
  const rawScriptMap = useMemo(() => new Map(scriptRecords.map((script) => [script.id, script])), [scriptRecords]);

  const reloadScriptsData = useCallback(async () => {
    const next = await loadTaskScriptData();
    setScriptRecords(next.records);
    setScripts(next.options);
  }, []);

  const syncTaskToScheduler = useCallback(
    async (
      task: TaskRecord,
      sourceScripts: Map<string, ScriptRecord> = rawScriptMap,
    ) => {
      await syncTaskRecordToScheduler(task, sourceScripts, upsertTask);
    },
    [rawScriptMap, upsertTask],
  );

  useEffect(() => {
    setRuntimeEvents(events);
  }, [events]);

  useEffect(() => {
    if (!active) {
      return;
    }
    let disposed = false;

    const bootstrap = async () => {
      try {
        const data = await bootstrapTaskPageData({
          listRuns,
          listTasks,
          upsertTask,
        });
        if (disposed) return;
        setConnections(data.connections);
        setScriptRecords(data.scriptRecords);
        setScripts(data.scripts);
        setTasks(data.tasks);
        setRuntimeEvents(data.runtimeEvents);
      } catch (error) {
        if (disposed) return;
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
  }, [active, listRuns, listTasks, reloadScriptsData, upsertTask]);

  const reloadTasksFromBackend = async () => {
    const items = await listTasks();
    setTasks(items.map(mapSchedulerTaskToRecord));
  };

  const connectionMap = useMemo(() => new Map(connections.map((item) => [item.id, item])), [connections]);
  const schedulableConnections = useMemo(() => connections.filter(isSchedulableConnectionOption), [connections]);
  const scriptOptionMap = useMemo(() => new Map(scripts.map((item) => [item.id, item])), [scripts]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const latestRunMap = useMemo(() => {
    const map = new Map<string, (typeof runtimeEvents)[number]>();
    for (const event of runtimeEvents) {
      const current = map.get(event.taskId);
      if (!current || event.createdAt > current.createdAt) {
        map.set(event.taskId, event);
      }
    }
    return map;
  }, [runtimeEvents]);

  const filteredTasks = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return tasks;
    return tasks.filter((task) => {
      const connectionName = connectionMap.get(task.connectionId)?.name ?? "";
      const scriptNames = task.steps
        .map((step) => scriptOptionMap.get(step.scriptId)?.name ?? "")
        .join(" ");
      return (
        task.name.toLowerCase().includes(normalized) ||
        connectionName.toLowerCase().includes(normalized) ||
        task.cronExpression.toLowerCase().includes(normalized) ||
        scriptNames.toLowerCase().includes(normalized)
      );
    });
  }, [connectionMap, query, scriptOptionMap, tasks]);

  const paginationEnabled = filteredTasks.length > 100;
  const pageSize = 50;
  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleTasks = paginationEnabled
    ? filteredTasks.slice((currentPage - 1) * pageSize, currentPage * pageSize)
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
    setPage(1);
  }, [query, tasks.length]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const resetDraft = () => {
    const defaultConnection = schedulableConnections[0]?.id ?? "";
    const defaultScript = scripts[0]?.id ?? "";
    setDraft(createDefaultTaskDraft(defaultConnection, defaultScript));
    setEditingId(null);
  };

  const openCreateDialog = () => {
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
  };

  const openEditDialog = (task: TaskRecord) => {
    setEditingId(task.id);
    setDraft({
      name: task.name,
      connectionId: task.connectionId,
      cronExpression: task.cronExpression,
      enabled: task.enabled,
      steps: task.steps.map((step, index) => ({
        ...step,
        condition: index === 0 ? "always" : step.condition,
      })),
    });
    setDialogOpen(true);
  };

  const toggleTaskSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleTaskEnabled = async (task: TaskRecord) => {
    const nextTask: TaskRecord = {
      ...task,
      enabled: !task.enabled,
      updatedAt: task.updatedAt + 1,
    };
    const previousTasks = tasks;
    setTasks((prev) => prev.map((item) => (item.id === task.id ? nextTask : item)));
    try {
      await syncTaskToScheduler(nextTask);
      await reloadTasksFromBackend();
      toast.success(nextTask.enabled ? labels.toggledOn : labels.toggledOff);
    } catch (error) {
      setTasks(previousTasks);
      throw error;
    }
  };

  const deleteTask = async (task: TaskRecord) => {
    const confirmed = await confirm({
      title: labels.deleteDialogTitle,
      message: labels.deleteConfirm(task.name),
      confirmText: t("workspaceFiles.deleteConfirmText"),
      cancelText: t("common.cancel"),
      destructive: true,
    });
    if (!confirmed) return;
    setTasks((prev) => prev.filter((item) => item.id !== task.id));
    setSelectedIds((prev) => prev.filter((id) => id !== task.id));
    if (selectedTaskId === task.id) {
      setSelectedTaskId(null);
    }
    await removeTask(task.id);
    await reloadTasksFromBackend();
    toast.success(labels.deleted);
  };

  const deleteSelectedTasks = async () => {
    if (selectedIds.length === 0) return;
    const confirmed = await confirm({
      title: labels.deleteSelectedDialogTitle,
      message: labels.deleteSelectedConfirm(selectedIds.length),
      confirmText: t("workspaceFiles.deleteConfirmText"),
      cancelText: t("common.cancel"),
      destructive: true,
    });
    if (!confirmed) return;
    const selectedIdSet = new Set(selectedIds);
    setTasks((prev) => prev.filter((task) => !selectedIdSet.has(task.id)));
    await Promise.all(selectedIds.map((id) => removeTask(id)));
    await reloadTasksFromBackend();
    toast.success(labels.batchDeleted(selectedIds.length));
    setSelectedIds([]);
  };

  const addStep = () => {
    const fallbackScript = scripts[0]?.id ?? "";
    if (!fallbackScript) {
      toast.info(labels.noScriptAvailable);
      return;
    }
    setDraft((prev) => {
      const condition: TaskCondition =
        prev.steps.length === 0 ? "always" : "onSuccess";
      return {
        ...prev,
        steps: [...prev.steps, createStep(fallbackScript, condition)],
      };
    });
  };

  const updateStep = (
    stepId: string,
    patch: Partial<TaskRecord["steps"][number]>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((step) =>
        step.id === stepId ? { ...step, ...patch } : step,
      ),
    }));
  };

  const removeStep = (stepId: string) => {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.filter((step) => step.id !== stepId),
    }));
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    setDraft((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.steps.length) return prev;
      const next = [...prev.steps];
      const current = next[index];
      next[index] = next[target];
      next[target] = current;
      return { ...prev, steps: next };
    });
  };

  const saveTask = async () => {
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
    if (!normalized.cronExpression) {
      toast.error(labels.validateSchedule);
      return;
    }
    const scheduleValidation = getTaskSchedulePreview(
      normalized.cronExpression,
      isEnglish,
    );
    if (!scheduleValidation.valid) {
      toast.error(scheduleValidation.error ?? labels.validateSchedule);
      return;
    }
    if (
      normalized.steps.length === 0 ||
      normalized.steps.some((step) => !step.scriptId)
    ) {
      toast.error(labels.validateScripts);
      return;
    }

    const now = Date.now();
    if (editingId) {
      const updatedTask: TaskRecord = {
        id: editingId,
        ...normalized,
        steps: normalized.steps.map((step, index) => ({
          ...step,
          condition: index === 0 ? "always" : step.condition,
        })),
        createdAt: tasks.find((task) => task.id === editingId)?.createdAt ?? now,
        updatedAt: now,
      };
      const previousTasks = tasks;
      try {
        setTasks((prev) =>
          prev.map((task) => (task.id === editingId ? updatedTask : task)),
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

    const createdTask: TaskRecord = {
      id: createId("task"),
      ...normalized,
      steps: normalized.steps.map((step, index) => ({
        ...step,
        condition: index === 0 ? "always" : step.condition,
      })),
      createdAt: now,
      updatedAt: now,
    };
    const previousTasks = tasks;
    const previousSelectedTaskId = selectedTaskId;
    try {
      setTasks((prev) => [createdTask, ...prev]);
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
  };

  const selectedTask = selectedTaskId !== null ? tasks.find((task) => task.id === selectedTaskId) ?? null : null;
  const selectedConnection = selectedTask ? connectionMap.get(selectedTask.connectionId) ?? null : null;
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
  const selectedLatestRun = selectedTask ? latestRunMap.get(selectedTask.id) ?? null : null;
  const selectedRecentEvents = useMemo(
    () =>
      selectedTask
        ? runtimeEvents.filter((event) => event.taskId === selectedTask.id).slice(0, 8)
        : [],
    [runtimeEvents, selectedTask],
  );
  const draftConnection = useMemo(() => connectionMap.get(draft.connectionId) ?? null, [connectionMap, draft.connectionId]);
  const editorConnections = useMemo(() => {
    if (!draftConnection || draftConnection.schedulable) {
      return schedulableConnections;
    }
    return [
      draftConnection,
      ...schedulableConnections.filter((item) => item.id !== draftConnection.id),
    ];
  }, [draftConnection, schedulableConnections]);
  const schedulePreview = useMemo(() => {
    if (!draft.cronExpression.trim()) {
      return null;
    }

    const preview = getTaskSchedulePreview(draft.cronExpression, isEnglish);
    if (!preview.valid) {
      return {
        tone: "error" as const,
        message: preview.error ?? labels.validateSchedule,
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
      message: isEnglish
        ? `Next run: ${nextRunLabel}`
        : `下一次触发：${nextRunLabel}`,
    };
  }, [draft.cronExpression, isEnglish, labels.validateSchedule, locale]);

  const taskRows = useMemo<TaskWorkbenchRow[]>(
    () =>
      visibleTasks.map((task) => {
        const connection = connectionMap.get(task.connectionId);
        const schedulable = connection?.schedulable ?? false;
        const latestRun = latestRunMap.get(task.id);
        return {
          task,
          schedulable,
          connectionLabel: connection
            ? `${connection.name} (${connection.protocol.toUpperCase()} ${connection.host}:${connection.port})`
            : labels.unknownConnection,
          flowText: describeTaskSteps(task, scripts, t),
          latestRunStatus: latestRun?.status ?? null,
          latestRunLabel: latestRun
            ? `${latestRun.status} · ${dateFormatter.format(new Date(latestRun.createdAt))}`
            : "-",
        };
      }),
    [connectionMap, dateFormatter, labels.unknownConnection, latestRunMap, scripts, t, visibleTasks],
  );

  const enabledCount = tasks.filter((task) => task.enabled).length;
  const editing = editingId !== null;

  return (
    <div className="h-full">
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
        onDeleteSelected={() => void deleteSelectedTasks()}
        onOpenCreateDialog={openCreateDialog}
        onRunTask={(task) =>
          void runNow(task.id).catch((error) =>
            toast.error(error instanceof Error ? error.message : String(error)),
          )
        }
        onEditTask={openEditDialog}
        onDeleteTask={(task) => void deleteTask(task)}
        onToggleTaskEnabled={(task) =>
          void toggleTaskEnabled(task).catch((error) =>
            toast.error(error instanceof Error ? error.message : String(error)),
          )
        }
        onPreviousPage={() => setPage((value) => Math.max(1, value - 1))}
        onNextPage={() =>
          setPage((value) => Math.min(totalPages, value + 1))
        }
        detailsPanel={
          <TaskDetailsPanel
            key={selectedTask?.id ?? "empty-task"}
            locale={locale}
            t={t}
            selectedTask={selectedTask}
            connection={selectedConnection}
            scriptItems={selectedScriptItems}
            latestRun={selectedLatestRun}
            recentEvents={selectedRecentEvents}
            onRunTask={(task) =>
              void runNow(task.id).catch((error) =>
                toast.error(error instanceof Error ? error.message : String(error)),
              )
            }
            onEditTask={openEditDialog}
            onDeleteTask={(task) => void deleteTask(task)}
          />
        }
      />

      <TaskEditorDialog
        open={dialogOpen}
        editing={editing}
        labels={labels}
        draft={draft}
        scheduleFeedback={schedulePreview}
        connections={editorConnections}
        scripts={scripts}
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
    </div>
  );
}
