"use client";

import { useMemo } from "react";
import { Input } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { cn } from "@utils/cn";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import {
  vncParamKeys,
  vncParamsManifest,
  vncParamValueToString,
} from "@models/connections/vnc-params";
import {
  connectionEditorUi,
  connectionEditorTypography,
  EditorCard,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";

interface VncEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

const SECTION_MAP: Record<SectionId, string | null> = {
  ssh: null,
  sshGeneral: null,
  sshAuth: null,
  sshNetwork: null,
  mosh: null,
  telnet: null,
  rlogin: null,
  serial: null,
  terminal: null,
  proxy: null,
  rdp: null,
  vnc: null,
  vncGeneral: "general",
  vncSecurity: "security",
  vncViewer: "viewer",
  vncPerformance: "performance",
};

const VNC_GROUP_LABELS = {
  alerts: { en: "Alerts", zh: "提醒" },
  transport: { en: "Transport", zh: "传输" },
  input: { en: "Input", zh: "输入" },
  security: { en: "Security", zh: "安全" },
  printing: { en: "Printing", zh: "打印" },
  clipboard: { en: "Clipboard", zh: "剪贴板" },
  display: { en: "Display", zh: "显示" },
  features: { en: "Features", zh: "功能" },
  viewer: { en: "Viewer", zh: "查看器" },
  files: { en: "Files", zh: "文件" },
  logging: { en: "Logging", zh: "日志" },
  team: { en: "Team", zh: "团队" },
  authentication: { en: "Authentication", zh: "认证" },
  performance: { en: "Performance", zh: "性能" },
  identity: { en: "Identity", zh: "身份" },
  recording: { en: "Recording", zh: "录制" },
  session: { en: "Session", zh: "会话" },
} as const;

const DEDICATED_VNC_PARAM_KEYS = new Set(["DesktopSize"]);

function updateParam(
  setDraft: VncEditorSectionProps["setDraft"],
  key: string,
  value: string | number | boolean,
) {
  setDraft((prev) => ({
    ...prev,
    vnc: {
      ...prev.vnc,
      params: {
        ...prev.vnc.params,
        [key]: value,
      },
    },
  }));
}

export function resetVisibleVncParams(
  setDraft: VncEditorSectionProps["setDraft"],
  paramKeys: string[],
) {
  setDraft((prev) => {
    const nextParams = { ...prev.vnc.params };
    for (const key of paramKeys) {
      const entry = vncParamsManifest[key];
      if (!entry) {
        continue;
      }
      nextParams[key] = entry.default;
    }
    return {
      ...prev,
      vnc: {
        ...prev.vnc,
        params: nextParams,
      },
    };
  });
}

export function isVncParamModified(
  draft: VncEditorSectionProps["draft"],
  paramKey: string,
) {
  const entry = vncParamsManifest[paramKey];
  if (!entry) {
    return false;
  }
  return draft.vnc.params[paramKey] !== entry.default;
}

export function getVisibleVncParamKeys(activeSection: SectionId) {
  const manifestSection = SECTION_MAP[activeSection];
  return vncParamKeys.filter((paramKey) => {
    if (DEDICATED_VNC_PARAM_KEYS.has(paramKey)) {
      return false;
    }
    const entry = vncParamsManifest[paramKey];
    if (!entry) {
      return false;
    }
    if (manifestSection && entry.section !== manifestSection) {
      return false;
    }
    return true;
  });
}

function getGroupLabel(group: string, isEnglish: boolean) {
  const localized = VNC_GROUP_LABELS[group as keyof typeof VNC_GROUP_LABELS];
  if (!localized) {
    return group;
  }
  return isEnglish ? localized.en : localized.zh;
}

function getSectionTitle(
  activeSection: SectionId,
  labels: VncEditorSectionProps["labels"],
) {
  switch (activeSection) {
    case "vncGeneral":
      return labels.general;
    case "vncSecurity":
      return labels.authentication;
    case "vncViewer":
      return labels.viewer;
    case "vncPerformance":
      return labels.performance;
    default:
      return labels.vnc;
  }
}

function ParamField({
  paramKey,
  draft,
  setDraft,
  checkboxClassName,
  isEnglish,
  labels,
}: {
  paramKey: string;
  draft: VncEditorSectionProps["draft"];
  setDraft: VncEditorSectionProps["setDraft"];
  checkboxClassName: string;
  isEnglish: boolean;
  labels: VncEditorSectionProps["labels"];
}) {
  const entry = vncParamsManifest[paramKey];
  const value = draft.vnc.params[paramKey] ?? entry.default;
  const modified = isVncParamModified(draft, paramKey);
  const groupLabel = getGroupLabel(entry.group, isEnglish);

  if (entry.type === "boolean") {
    return (
      <div
        className={cn(
          "rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] px-3 py-3",
          connectionEditorTypography.body,
        )}
      >
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                title={paramKey}
                className="min-w-0 max-w-full truncate font-medium text-[color:var(--theme-text-primary)]"
              >
                {paramKey}
              </span>
              <span className="rounded-full border border-[color:var(--theme-border-primary)] px-2 py-0.5 text-[11px] leading-none text-[color:var(--theme-text-secondary)]">
                {groupLabel}
              </span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] leading-none",
                  modified
                    ? "border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_30%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,transparent)] text-[color:var(--theme-accent-primary)]"
                    : "border border-[color:var(--theme-border-primary)] text-[color:var(--theme-text-secondary)]",
                )}
              >
                {modified ? labels.vncModified : labels.vncDefaultState}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-start md:justify-end">
            <input
              type="checkbox"
              checked={value === true}
              onChange={(event) => updateParam(setDraft, paramKey, event.target.checked)}
              className={checkboxClassName}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] px-3 py-3">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(210px,248px)] md:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              title={paramKey}
              className="min-w-0 max-w-full truncate font-medium text-[color:var(--theme-text-primary)]"
            >
              {paramKey}
            </span>
            <span className="rounded-full border border-[color:var(--theme-border-primary)] px-2 py-0.5 text-[11px] leading-none text-[color:var(--theme-text-secondary)]">
              {groupLabel}
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] leading-none",
                modified
                  ? "border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_30%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,transparent)] text-[color:var(--theme-accent-primary)]"
                  : "border border-[color:var(--theme-border-primary)] text-[color:var(--theme-text-secondary)]",
              )}
            >
              {modified ? labels.vncModified : labels.vncDefaultState}
            </span>
          </div>
        </div>
        <div className="min-w-0">
          {entry.type === "enum" ? (
            <select
              value={String(value)}
              className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] px-3 text-sm text-[color:var(--theme-text-primary)]"
              onChange={(event) => updateParam(setDraft, paramKey, event.target.value)}
            >
              {(entry.enumValues ?? []).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          ) : (
            <Input
              className={connectionEditorUi.input}
              type={entry.type === "integer" ? "number" : entry.secret ? "password" : "text"}
              value={vncParamValueToString(value)}
              onChange={(event) =>
                updateParam(
                  setDraft,
                  paramKey,
                  entry.type === "integer"
                    ? Number(event.target.value)
                    : event.target.value,
                )
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function VncEditorSection({
  activeSection,
  draft,
  setDraft,
  labels,
  checkboxClassName,
  isEnglish,
}: VncEditorSectionProps) {
  const visibleParamKeys = useMemo(
    () => getVisibleVncParamKeys(activeSection),
    [activeSection],
  );

  const groupedKeys = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const key of visibleParamKeys) {
      const group = vncParamsManifest[key]?.group ?? "misc";
      const bucket = groups.get(group) ?? [];
      bucket.push(key);
      groups.set(group, bucket);
    }
    return [...groups.entries()];
  }, [visibleParamKeys]);

  const sectionTitle = getSectionTitle(activeSection, labels);
  const desktopSizeValue = String(
    draft.vnc.params.DesktopSize ?? vncParamsManifest.DesktopSize?.default ?? "1440x864",
  );
  const desktopSizeOptions = vncParamsManifest.DesktopSize?.enumValues ?? [];

  return (
    <div className="space-y-4">
      <EditorCard title={sectionTitle}>
        {activeSection === "vncGeneral" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>
                {labels.name}
                <RequiredMark />
              </span>
              <Input
                className={connectionEditorUi.input}
                value={draft.name}
                onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="vnc-console"
              />
            </label>

            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>
                {labels.host}
                <RequiredMark />
              </span>
              <Input
                className={connectionEditorUi.input}
                value={draft.host}
                onChange={(event) => setDraft((prev) => ({ ...prev, host: event.target.value }))}
                placeholder="10.0.6.43"
              />
            </label>

            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>{labels.port}</span>
              <Input
                className={connectionEditorUi.input}
                type="number"
                min={1}
                max={65535}
                value={draft.port}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, port: Number(event.target.value) }))
                }
                placeholder={String(defaultPortByProtocol(draft.protocol))}
              />
            </label>

            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>{labels.resolution}</span>
              <Select
                value={desktopSizeValue}
                onValueChange={(value) => updateParam(setDraft, "DesktopSize", value)}
              >
                <SelectTrigger className="h-10">
                  <SelectValue placeholder={labels.resolution} />
                </SelectTrigger>
                <SelectContent>
                  {desktopSizeOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option.replace("x", " x ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>

            <label className="space-y-1.5 md:col-span-2">
              <span className={connectionEditorTypography.label}>{labels.remark}</span>
              <Input
                className={connectionEditorUi.input}
                value={draft.remark}
                onChange={(event) => setDraft((prev) => ({ ...prev, remark: event.target.value }))}
                placeholder={isEnglish ? "Profile note" : "配置备注"}
              />
            </label>
          </div>
        ) : null}

        <div
          className={cn(
            "space-y-3",
            activeSection === "vncGeneral"
              ? "border-t border-[color:var(--theme-border-primary)] pt-3"
              : "",
          )}
        >
          {groupedKeys.map(([group, keys]) => (
            <div key={group} className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
                  {getGroupLabel(group, isEnglish)}
                </span>
                <span className="rounded-full border border-[color:var(--theme-border-primary)] px-2 py-0.5 text-[11px] leading-none text-[color:var(--theme-text-secondary)]">
                  {keys.length}
                </span>
              </div>
              <div className="space-y-2">
                {keys.map((paramKey) => (
                  <ParamField
                    key={paramKey}
                    paramKey={paramKey}
                    draft={draft}
                    setDraft={setDraft}
                    checkboxClassName={checkboxClassName}
                    isEnglish={isEnglish}
                    labels={labels}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </EditorCard>
    </div>
  );
}
