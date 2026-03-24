"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileCode2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@components/ui/button";
import { Input, Textarea } from "@components/ui/input";
import { useI18n } from "@hooks/app/use-i18n";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import {
  SCRIPTS_CHANGED_EVENT,
  createScript as createScriptRecord,
  deleteScript as deleteScriptRecord,
  listScripts,
  updateScript as updateScriptRecord,
} from "@services/api/scripts";
import {
  parseShCommands,
  sortScripts,
  type ScriptRecord,
  type ScriptType,
} from "@models/scripts/script-model";

type ScriptsScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

type ScriptEditorDraft = {
  name: string;
  type: ScriptType;
  content: string;
};

const LARGE_LIST_PAGE_SIZE = 50;

function createScriptId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `draft-${crypto.randomUUID()}`;
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyEditorDraft(): ScriptEditorDraft {
  return {
    name: "",
    type: "shell",
    content: "",
  };
}

function toEditorDraft(script: ScriptRecord | null): ScriptEditorDraft {
  if (!script) {
    return createEmptyEditorDraft();
  }

  return {
    name: script.name,
    type: script.type,
    content: script.commands.join("\n"),
  };
}

function toDraftSignature(draft: ScriptEditorDraft) {
  return JSON.stringify(draft);
}

function toScriptSignature(script: ScriptRecord | null) {
  return toDraftSignature(toEditorDraft(script));
}

function resolvePageForScript(scripts: ScriptRecord[], selectedId: string | null) {
  if (scripts.length <= 100 || !selectedId) {
    return 1;
  }

  const index = scripts.findIndex((item) => item.id === selectedId);
  if (index < 0) {
    return 1;
  }

  return Math.floor(index / LARGE_LIST_PAGE_SIZE) + 1;
}

function sortVisibleScripts(
  persistedScripts: ScriptRecord[],
  draftRecord: ScriptRecord | null,
) {
  return sortScripts(
    draftRecord ? [draftRecord, ...persistedScripts] : persistedScripts,
  );
}

export default function ScriptsPage({
  active = true,
}: ScriptsScreenProps) {
  const { t, isEnglish } = useI18n();
  const { confirm } = useAppDialog();
  const [persistedScripts, setPersistedScripts] = useState<ScriptRecord[]>([]);
  const [draftRecord, setDraftRecord] = useState<ScriptRecord | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorDraft, setEditorDraft] = useState<ScriptEditorDraft>(
    createEmptyEditorDraft,
  );
  const [page, setPage] = useState(1);

  const labels = useMemo(
    () => ({
      title: t("scriptsPage.title"),
      subtitle: t("scriptsPage.subtitle"),
      newScript: t("scriptsPage.newScript"),
      save: t("scriptsPage.save"),
      delete: t("scriptsPage.delete"),
      empty: t("scriptsPage.empty"),
      emptyHint: t("scriptsPage.emptyHint"),
      name: t("scriptsPage.name"),
      type: t("scriptsPage.type"),
      shell: t("scriptsPage.shell"),
      workflow: t("scriptsPage.workflow"),
      content: t("scriptsPage.content"),
      placeholder: t("scriptsPage.placeholder"),
      commandCount: t("scriptsPage.commandCount"),
      saved: t("scriptsPage.saved"),
      deleted: t("scriptsPage.deleted"),
      deleteDialogTitle: t("scriptsPage.deleteDialogTitle"),
      deleteConfirm: t("scriptsPage.deleteConfirm"),
      missingName: t("scriptsPage.missingName"),
      missingSelection: t("scriptsPage.missingSelection"),
      paginationPrev: t("scriptsPage.paginationPrev"),
      paginationNext: t("scriptsPage.paginationNext"),
      paginationIndicator: (current: number, total: number) =>
        t("scriptsPage.paginationIndicator", { current, total }),
      scriptListMeta: (scriptType: string, count: number) =>
        t("scriptsPage.scriptListMeta", { type: scriptType, count }),
    }),
    [t],
  );

  const visibleScripts = useMemo(
    () => sortVisibleScripts(persistedScripts, draftRecord),
    [draftRecord, persistedScripts],
  );
  const selectedScript = useMemo(
    () => visibleScripts.find((item) => item.id === selectedId) ?? null,
    [selectedId, visibleScripts],
  );
  const selectedIsLocalDraft = draftRecord?.id === selectedId;
  const hasUnsavedChanges =
    selectedScript !== null &&
    toDraftSignature(editorDraft) !== toScriptSignature(selectedScript);
  const paginationEnabled = visibleScripts.length > 100;
  const totalPages = Math.max(
    1,
    Math.ceil(visibleScripts.length / LARGE_LIST_PAGE_SIZE),
  );
  const currentPage = paginationEnabled ? Math.min(page, totalPages) : 1;
  const pagedScripts = paginationEnabled
    ? visibleScripts.slice(
        (currentPage - 1) * LARGE_LIST_PAGE_SIZE,
        currentPage * LARGE_LIST_PAGE_SIZE,
      )
    : visibleScripts;

  const setSelection = useCallback(
    (
      nextSelectedId: string | null,
      nextPersistedScripts: ScriptRecord[] = persistedScripts,
      nextDraftRecord: ScriptRecord | null = draftRecord,
      options?: { preserveDirtySelection?: boolean },
    ) => {
      const nextVisibleScripts = sortVisibleScripts(
        nextPersistedScripts,
        nextDraftRecord,
      );
      const nextSelected =
        nextVisibleScripts.find((item) => item.id === nextSelectedId) ??
        nextVisibleScripts[0] ??
        null;

      setSelectedId(nextSelected?.id ?? null);
      if (
        !options?.preserveDirtySelection ||
        !selectedScript ||
        !nextSelected ||
        selectedScript.id !== nextSelected.id ||
        !hasUnsavedChanges
      ) {
        setEditorDraft(toEditorDraft(nextSelected));
      }
      setPage(resolvePageForScript(nextVisibleScripts, nextSelected?.id ?? null));
    },
    [draftRecord, hasUnsavedChanges, persistedScripts, selectedScript],
  );

  const confirmDiscardChanges = useCallback(async () => {
    if (!hasUnsavedChanges) {
      return true;
    }

    return confirm({
      title: isEnglish ? "Unsaved changes" : "未保存的修改",
      message: isEnglish
        ? "You have unsaved script changes. Discard them and continue?"
        : "当前脚本还有未保存的修改，确定放弃并继续吗？",
      confirmText: isEnglish ? "Discard" : "放弃修改",
      cancelText: t("common.cancel"),
      destructive: true,
    });
  }, [confirm, hasUnsavedChanges, isEnglish, t]);

  const reconcilePersistedScripts = useCallback(
    (
      nextPersistedScripts: ScriptRecord[],
      preferredSelectedId?: string | null,
      nextDraftRecord: ScriptRecord | null = draftRecord,
      options?: { preserveDirtySelection?: boolean },
    ) => {
      const ordered = sortScripts(nextPersistedScripts);
      setPersistedScripts(ordered);
      setSelection(
        preferredSelectedId === undefined ? selectedId : preferredSelectedId,
        ordered,
        nextDraftRecord,
        options,
      );
    },
    [draftRecord, selectedId, setSelection],
  );

  useEffect(() => {
    if (!active) {
      return;
    }
    let disposed = false;

    const reload = async () => {
      try {
        const records = await listScripts();
        if (disposed) return;
        reconcilePersistedScripts(records, undefined, draftRecord, {
          preserveDirtySelection: true,
        });
      } catch (error) {
        if (disposed) return;
        toast.error(error instanceof Error ? error.message : String(error));
      }
    };

    void reload();

    const handleChanged = () => {
      void reload();
    };

    window.addEventListener(SCRIPTS_CHANGED_EVENT, handleChanged);
    return () => {
      disposed = true;
      window.removeEventListener(SCRIPTS_CHANGED_EVENT, handleChanged);
    };
  }, [active, draftRecord, reconcilePersistedScripts]);

  useEffect(() => {
    if (!hasUnsavedChanges) {
      return;
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  const attemptSelectScript = useCallback(
    async (nextSelectedId: string | null) => {
      if (nextSelectedId === selectedId) {
        return;
      }
      const canLeave = await confirmDiscardChanges();
      if (!canLeave) {
        return;
      }
      setSelection(nextSelectedId);
    },
    [confirmDiscardChanges, selectedId, setSelection],
  );

  const createScript = useCallback(async () => {
    const canLeave = await confirmDiscardChanges();
    if (!canLeave) {
      return;
    }

    const now = Date.now();
    const nextDraftRecord: ScriptRecord = {
      id: createScriptId(),
      name: labels.newScript,
      type: "shell",
      commands: [],
      createdAt: now,
      updatedAt: now,
    };

    setDraftRecord(nextDraftRecord);
    setSelectedId(nextDraftRecord.id);
    setEditorDraft(toEditorDraft(nextDraftRecord));
    setPage(1);
  }, [confirmDiscardChanges, labels.newScript]);

  const saveSelected = useCallback(async () => {
    if (!selectedScript) {
      toast.info(labels.missingSelection);
      return;
    }

    const normalizedName = editorDraft.name.trim();
    if (!normalizedName) {
      toast.error(labels.missingName);
      return;
    }

    const patch = {
      name: normalizedName,
      type: editorDraft.type,
      commands: parseShCommands(editorDraft.content),
      updatedAt: Date.now(),
    };

    if (selectedIsLocalDraft) {
      const created = await createScriptRecord({
        ...selectedScript,
        ...patch,
      });
      setDraftRecord(null);
      reconcilePersistedScripts(await listScripts(), created.id, null);
      toast.success(labels.saved);
      return;
    }

    await updateScriptRecord(selectedScript.id, patch);
    reconcilePersistedScripts(await listScripts(), selectedScript.id);
    toast.success(labels.saved);
  }, [
    editorDraft,
    labels.missingName,
    labels.missingSelection,
    labels.saved,
    reconcilePersistedScripts,
    selectedIsLocalDraft,
    selectedScript,
  ]);

  const deleteSelected = useCallback(async () => {
    if (!selectedScript) {
      toast.info(labels.missingSelection);
      return;
    }

    const confirmed = await confirm({
      title: labels.deleteDialogTitle,
      message: labels.deleteConfirm,
      confirmText: t("workspaceFiles.deleteConfirmText"),
      cancelText: t("common.cancel"),
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    if (selectedIsLocalDraft) {
      setDraftRecord(null);
      setSelection(null, persistedScripts, null);
      toast.success(labels.deleted);
      return;
    }

    await deleteScriptRecord(selectedScript.id);
    const nextPersistedScripts = persistedScripts.filter(
      (item) => item.id !== selectedScript.id,
    );
    reconcilePersistedScripts(nextPersistedScripts, null);
    toast.success(labels.deleted);
  }, [
    confirm,
    labels.deleteConfirm,
    labels.deleteDialogTitle,
    labels.deleted,
    labels.missingSelection,
    persistedScripts,
    reconcilePersistedScripts,
    selectedIsLocalDraft,
    selectedScript,
    setSelection,
    t,
  ]);

  return (
    <div className="app-tech-page flex h-full flex-col text-[color:var(--foreground)]">
      <div className="app-toolbar-strip app-surface-dense app-tech-chrome app-chrome app-tech-layer flex h-14 items-center justify-between rounded-none border-x-0 border-t-0 px-6">
        <div className="flex items-center gap-3">
          <div className="app-surface-dense app-tech-badge rounded-lg border-[color:var(--app-panel-border)] p-2">
            <FileCode2 className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">{labels.title}</h1>
            <p className="text-xs text-[color:var(--muted-foreground)]">
              {labels.subtitle}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void deleteSelected()}>
            <Trash2 className="h-4 w-4" />
            {labels.delete}
          </Button>
          <Button size="sm" variant="outline" onClick={() => void saveSelected()}>
            <Save className="h-4 w-4" />
            {labels.save}
          </Button>
          <Button size="sm" onClick={() => void createScript()}>
            <Plus className="h-4 w-4" />
            {labels.newScript}
          </Button>
        </div>
      </div>

      <div className="app-tech-layer flex-1 overflow-auto p-5">
        <div className="mx-auto grid max-w-7xl gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="app-surface-card app-tech-panel min-h-[30rem] rounded-xl p-3">
            <div className="mb-3 text-xs text-[color:var(--muted-foreground)]">
              {labels.emptyHint}
            </div>
            <div className="space-y-2">
              {visibleScripts.length > 0 ? (
                pagedScripts.map((script) => {
                  const selected = script.id === selectedId;
                  const scriptTypeLabel =
                    script.type === "workflow" ? labels.workflow : labels.shell;
                  const isLocalDraft = draftRecord?.id === script.id;
                  return (
                    <button
                      key={script.id}
                      type="button"
                      onClick={() => {
                        void attemptSelectScript(script.id);
                      }}
                      className={[
                        "app-tech-row flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors",
                        selected
                          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_28%,var(--theme-border-primary)_72%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,var(--theme-bg-secondary)_88%)]"
                          : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] hover:bg-[color:var(--theme-bg-hover)]",
                      ].join(" ")}
                    >
                      <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--theme-accent-primary)]" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-[color:var(--theme-text-primary)]">
                          {script.name}
                        </div>
                        <div className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
                          {isLocalDraft
                            ? isEnglish
                              ? "Local draft"
                              : "本地草稿"
                            : labels.scriptListMeta(
                                scriptTypeLabel,
                                script.commands.length,
                              )}
                        </div>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="rounded-xl border border-dashed border-[color:var(--theme-border-primary)] px-4 py-10 text-center text-sm text-[color:var(--theme-text-secondary)]">
                  <div>{labels.empty}</div>
                  <div className="mt-1 text-xs">{labels.emptyHint}</div>
                </div>
              )}
            </div>
            {paginationEnabled ? (
              <div className="mt-3 flex items-center justify-between text-xs text-[color:var(--muted-foreground)]">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  {labels.paginationPrev}
                </Button>
                <span>{labels.paginationIndicator(currentPage, totalPages)}</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                >
                  {labels.paginationNext}
                </Button>
              </div>
            ) : null}
          </aside>

          <section className="app-surface-card app-tech-panel min-h-[30rem] rounded-xl p-4">
            {selectedScript ? (
              <div className="space-y-4">
                {hasUnsavedChanges ? (
                  <div className="rounded-xl border border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_14%,var(--theme-bg-secondary)_86%)] px-3 py-2 text-xs text-[color:var(--theme-text-primary)]">
                    {isEnglish
                      ? "You have unsaved changes in the current script."
                      : "当前脚本有未保存的修改。"}
                  </div>
                ) : null}

                <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_180px_140px]">
                  <label className="space-y-1.5">
                    <span className="text-xs text-[color:var(--theme-text-secondary)]">
                      {labels.name}
                    </span>
                    <Input
                      value={editorDraft.name}
                      onChange={(event) =>
                        setEditorDraft((prev) => ({
                          ...prev,
                          name: event.target.value,
                        }))
                      }
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="text-xs text-[color:var(--theme-text-secondary)]">
                      {labels.type}
                    </span>
                    <select
                      value={editorDraft.type}
                      onChange={(event) =>
                        setEditorDraft((prev) => ({
                          ...prev,
                          type: event.target.value as ScriptType,
                        }))
                      }
                      className="h-10 w-full rounded-lg border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm text-[color:var(--theme-text-primary)] outline-none transition-all focus:border-[color:var(--theme-accent-primary)]"
                    >
                      <option value="shell">{labels.shell}</option>
                      <option value="workflow">{labels.workflow}</option>
                    </select>
                  </label>

                  <div className="app-surface-dense rounded-xl border border-[color:var(--theme-border-primary)] px-3 py-2">
                    <div className="text-xs text-[color:var(--theme-text-secondary)]">
                      {labels.commandCount}
                    </div>
                    <div className="mt-1 text-lg font-semibold text-[color:var(--theme-text-primary)]">
                      {parseShCommands(editorDraft.content).length}
                    </div>
                  </div>
                </div>

                <label className="space-y-1.5">
                  <span className="text-xs text-[color:var(--theme-text-secondary)]">
                    {labels.content}
                  </span>
                  <Textarea
                    value={editorDraft.content}
                    onChange={(event) =>
                      setEditorDraft((prev) => ({
                        ...prev,
                        content: event.target.value,
                      }))
                    }
                    placeholder={labels.placeholder}
                    className="min-h-[22rem] font-mono text-sm leading-6"
                  />
                </label>
              </div>
            ) : (
              <div className="flex h-full min-h-[24rem] items-center justify-center rounded-xl border border-dashed border-[color:var(--theme-border-primary)] text-sm text-[color:var(--theme-text-secondary)]">
                {labels.emptyHint}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
