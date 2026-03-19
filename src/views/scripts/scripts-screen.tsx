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

function createScriptId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `script-${crypto.randomUUID()}`;
  }
  return `script-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createDraftScript(isEnglish: boolean): ScriptRecord {
  const now = Date.now();
  return {
    id: createScriptId(),
    name: isEnglish ? "New Script" : "鏂板缓鑴氭湰",
    type: "shell",
    commands: [],
    createdAt: now,
    updatedAt: now,
  };
}

function toEditorContent(script: ScriptRecord | null): string {
  return script ? script.commands.join("\n") : "";
}

type ScriptsPageState = {
  scripts: ScriptRecord[];
  selectedId: string | null;
  name: string;
  type: ScriptType;
  content: string;
};

function createInitialState(): ScriptsPageState {
  return {
    scripts: [],
    selectedId: null,
    name: "",
    type: "shell",
    content: "",
  };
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

type ScriptsScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

const LARGE_LIST_PAGE_SIZE = 50;

export default function ScriptsPage({
  active = true,
}: ScriptsScreenProps) {
  const { isEnglish } = useI18n();
  const { confirm } = useAppDialog();
  const [state, setState] = useState<ScriptsPageState>(createInitialState);
  const [page, setPage] = useState(1);
  const { scripts, selectedId, name, type, content } = state;

  const labels = useMemo(
    () => ({
      title: isEnglish ? "Scripts" : "鑴氭湰涓績",
      subtitle: isEnglish
        ? "Manage reusable scripts for workspace and scheduler."
        : "缁熶竴绠＄悊宸ヤ綔鍖轰笌浠诲姟璋冨害鍙鐢ㄧ殑鑴氭湰銆?",
      newScript: isEnglish ? "New Script" : "鏂板缓鑴氭湰",
      save: isEnglish ? "Save" : "淇濆瓨",
      delete: isEnglish ? "Delete" : "鍒犻櫎",
      empty: isEnglish ? "No scripts yet." : "杩樻病鏈夎剼鏈€?",
      emptyHint: isEnglish
        ? "Create one to make it available in tasks and workspace."
        : "鍒涘缓鍚庡嵆鍙湪浠诲姟椤靛拰宸ヤ綔鍖轰腑澶嶇敤銆?",
      name: isEnglish ? "Name" : "鍚嶇О",
      type: isEnglish ? "Type" : "绫诲瀷",
      shell: isEnglish ? "Shell" : "Shell",
      workflow: isEnglish ? "Workflow" : "宸ヤ綔娴?",
      content: isEnglish ? "Commands" : "鍛戒护鍐呭",
      placeholder: isEnglish
        ? "One command per line. Lines starting with # are ignored."
        : "姣忚涓€鏉″懡浠わ紝浠?# 寮€澶寸殑琛屼細琚拷鐣ャ€?",
      commandCount: isEnglish ? "Commands" : "鍛戒护鏁?",
      saved: isEnglish ? "Script saved." : "鑴氭湰宸蹭繚瀛樸€?",
      deleted: isEnglish ? "Script deleted." : "鑴氭湰宸插垹闄ゃ€?",
      deleteConfirm: isEnglish
        ? "Delete the selected script?"
        : "纭鍒犻櫎褰撳墠鑴氭湰鍚楋紵",
      missingName: isEnglish ? "Script name is required." : "鑴氭湰鍚嶇О涓嶈兘涓虹┖銆?",
      missingSelection: isEnglish
        ? "Select a script first."
        : "璇峰厛閫夋嫨涓€涓剼鏈€?",
    }),
    [isEnglish],
  );

  const selectedScript = useMemo(
    () => scripts.find((item) => item.id === selectedId) ?? null,
    [scripts, selectedId],
  );
  const paginationEnabled = scripts.length > 100;
  const totalPages = Math.max(
    1,
    Math.ceil(scripts.length / LARGE_LIST_PAGE_SIZE),
  );
  const currentPage = paginationEnabled ? Math.min(page, totalPages) : 1;
  const visibleScripts = paginationEnabled
    ? scripts.slice(
        (currentPage - 1) * LARGE_LIST_PAGE_SIZE,
        currentPage * LARGE_LIST_PAGE_SIZE,
      )
    : scripts;

  const syncStateFromScripts = useCallback(
    (nextScripts: ScriptRecord[], preferredSelectedId?: string | null) => {
      const ordered = sortScripts(nextScripts);
      let nextPage = 1;
      setState((prev) => {
        const candidateId =
          preferredSelectedId === undefined ? prev.selectedId : preferredSelectedId;
        const nextSelected =
          ordered.find((item) => item.id === candidateId) ?? ordered[0] ?? null;
        nextPage = resolvePageForScript(ordered, nextSelected?.id ?? null);
        return {
          scripts: ordered,
          selectedId: nextSelected?.id ?? null,
          name: nextSelected?.name ?? "",
          type: nextSelected?.type ?? "shell",
          content: toEditorContent(nextSelected),
        };
      });
      setPage(nextPage);
    },
    [],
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
        syncStateFromScripts(records);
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
  }, [active, syncStateFromScripts]);

  const selectScript = useCallback(
    (nextSelectedId: string | null, nextScripts: ScriptRecord[] = scripts) => {
      const nextSelected =
        nextScripts.find((item) => item.id === nextSelectedId) ?? null;
      setState((prev) => ({
        ...prev,
        selectedId: nextSelected?.id ?? null,
        name: nextSelected?.name ?? "",
        type: nextSelected?.type ?? "shell",
        content: toEditorContent(nextSelected),
      }));
      setPage(resolvePageForScript(nextScripts, nextSelected?.id ?? null));
    },
    [scripts],
  );

  const reloadScripts = useCallback(
    async (preferredSelectedId?: string | null) => {
      const records = await listScripts();
      syncStateFromScripts(records, preferredSelectedId);
    },
    [syncStateFromScripts],
  );

  const createScript = async () => {
    const next = createDraftScript(isEnglish);
    await createScriptRecord(next);
    await reloadScripts(next.id);
  };

  const saveSelected = async () => {
    if (!selectedId) {
      toast.info(labels.missingSelection);
      return;
    }
    const normalizedName = name.trim();
    if (!normalizedName) {
      toast.error(labels.missingName);
      return;
    }
    await updateScriptRecord(selectedId, {
      name: normalizedName,
      type,
      commands: parseShCommands(content),
      updatedAt: Date.now(),
    });
    await reloadScripts(selectedId);
    toast.success(labels.saved);
  };

  const deleteSelected = async () => {
    if (!selectedScript) {
      toast.info(labels.missingSelection);
      return;
    }
    const confirmed = await confirm({
      title: isEnglish ? "Delete Script" : "删除脚本",
      message: labels.deleteConfirm,
      confirmText: isEnglish ? "Delete" : "删除",
      cancelText: isEnglish ? "Cancel" : "取消",
      destructive: true,
    });
    if (!confirmed) return;
    await deleteScriptRecord(selectedScript.id);
    const nextScripts = scripts.filter((item) => item.id !== selectedScript.id);
    await reloadScripts(nextScripts[0]?.id ?? null);
    toast.success(labels.deleted);
  };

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
              {scripts.length > 0 ? (
                visibleScripts.map((script) => {
                  const selected = script.id === selectedId;
                  return (
                    <button
                      key={script.id}
                      type="button"
                      onClick={() => selectScript(script.id)}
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
                          {script.type === "workflow" ? labels.workflow : labels.shell}
                          {" 路 "}
                          {labels.commandCount}: {script.commands.length}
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
                  Prev
                </Button>
                <span>
                  Page {currentPage} / {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </aside>

          <section className="app-surface-card app-tech-panel min-h-[30rem] rounded-xl p-4">
            {selectedScript ? (
              <div className="space-y-4">
                <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_180px_140px]">
                  <label className="space-y-1.5">
                    <span className="text-xs text-[color:var(--theme-text-secondary)]">
                      {labels.name}
                    </span>
                    <Input
                      value={name}
                      onChange={(event) =>
                        setState((prev) => ({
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
                      value={type}
                      onChange={(event) =>
                        setState((prev) => ({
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
                      {parseShCommands(content).length}
                    </div>
                  </div>
                </div>

                <label className="space-y-1.5">
                  <span className="text-xs text-[color:var(--theme-text-secondary)]">
                    {labels.content}
                  </span>
                  <Textarea
                    value={content}
                    onChange={(event) =>
                      setState((prev) => ({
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
