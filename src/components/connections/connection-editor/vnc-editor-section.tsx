"use client";

import { useMemo, useState } from "react";
import { Input } from "@components/ui/input";
import { cn } from "@utils/cn";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import {
  getVncManifestEntry,
  vncParamKeys,
  vncParamsManifest,
  vncParamValueToString,
} from "@models/connections/vnc-params";
import {
  connectionEditorTypography,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";

interface VncEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

const SECTION_MAP: Record<SectionId, string | null> = {
  ssh: null,
  mosh: null,
  telnet: null,
  rlogin: null,
  serial: null,
  terminal: null,
  proxy: null,
  rdp: null,
  webrtc: null,
  vnc: null,
  vncGeneral: "general",
  vncSecurity: "security",
  vncViewer: "viewer",
  vncPerformance: "performance",
};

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

function resetParam(setDraft: VncEditorSectionProps["setDraft"], key: string) {
  const entry = getVncManifestEntry(key);
  if (!entry) {
    return;
  }
  updateParam(setDraft, key, entry.default);
}

function ParamField({
  paramKey,
  draft,
  setDraft,
  checkboxClassName,
}: {
  paramKey: string;
  draft: VncEditorSectionProps["draft"];
  setDraft: VncEditorSectionProps["setDraft"];
  checkboxClassName: string;
}) {
  const entry = vncParamsManifest[paramKey];
  const value = draft.vnc.params[paramKey] ?? entry.default;

  if (entry.type === "boolean") {
    return (
      <label
        className={cn(
          "flex items-center justify-between gap-3 rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 py-3",
          connectionEditorTypography.body,
        )}
      >
        <div className="min-w-0">
          <div className="font-medium text-[color:var(--theme-text-primary)]">{paramKey}</div>
          <div className="text-xs text-[color:var(--theme-text-secondary)]">{entry.group}</div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="text-xs text-[color:var(--theme-text-secondary)] hover:text-[color:var(--theme-text-primary)]"
            onClick={() => resetParam(setDraft, paramKey)}
          >
            Reset
          </button>
          <input
            type="checkbox"
            checked={value === true}
            onChange={(event) => updateParam(setDraft, paramKey, event.target.checked)}
            className={checkboxClassName}
          />
        </div>
      </label>
    );
  }

  return (
    <label className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className={connectionEditorTypography.label}>{paramKey}</span>
        <button
          type="button"
          className="text-xs text-[color:var(--theme-text-secondary)] hover:text-[color:var(--theme-text-primary)]"
          onClick={() => resetParam(setDraft, paramKey)}
        >
          Reset
        </button>
      </div>
      {entry.type === "enum" ? (
        <select
          value={String(value)}
          className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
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
      <div className="text-xs text-[color:var(--theme-text-secondary)]">{entry.group}</div>
    </label>
  );
}

export function VncEditorSection({
  activeSection,
  draft,
  setDraft,
  labels,
  checkboxClassName,
}: VncEditorSectionProps) {
  const [search, setSearch] = useState("");
  const manifestSection = SECTION_MAP[activeSection];

  const visibleParamKeys = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return vncParamKeys.filter((paramKey) => {
      const entry = vncParamsManifest[paramKey];
      if (!entry) {
        return false;
      }
      if (manifestSection && entry.section !== manifestSection) {
        return false;
      }
      if (!keyword) {
        return true;
      }
      return (
        paramKey.toLowerCase().includes(keyword) ||
        entry.group.toLowerCase().includes(keyword)
      );
    });
  }, [manifestSection, search]);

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

  return (
    <div className="space-y-4">
      {activeSection === "vncGeneral" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>
              {labels.name}
              <RequiredMark />
            </span>
            <Input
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
              value={draft.host}
              onChange={(event) => setDraft((prev) => ({ ...prev, host: event.target.value }))}
              placeholder="10.0.6.43"
            />
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.port}</span>
            <Input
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

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.remark}</span>
            <Input
              value={draft.remark}
              onChange={(event) => setDraft((prev) => ({ ...prev, remark: event.target.value }))}
              placeholder="Profile note"
            />
          </label>
        </div>
      ) : null}

      <label className="space-y-1.5">
        <span className={connectionEditorTypography.label}>Parameter Search</span>
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="ColorLevel / clipboard / monitor"
        />
      </label>

      {groupedKeys.map(([group, keys]) => (
        <div key={group} className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
            {group}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {keys.map((paramKey) => (
              <ParamField
                key={paramKey}
                paramKey={paramKey}
                draft={draft}
                setDraft={setDraft}
                checkboxClassName={checkboxClassName}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
