"use client";

import { Input } from "@components/ui/input";
import { cn } from "@utils/cn";
import type {
  ConnectionConfigDraft,
  VncAdvancedOptionValue,
} from "@models/connections/connection-types";
import {
  resolveVncOptionValue,
  type VncExpertCatalogItem,
} from "@models/connections/vnc-expert-catalog";
import { connectionEditorTypography } from "./shared";

function formatVncValue(value: VncAdvancedOptionValue): string {
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  return String(value);
}

type VncEditorExpertPanelProps = {
  draft: ConnectionConfigDraft;
  isEnglish: boolean;
  filterKeyword: string;
  setFilterKeyword: (value: string) => void;
  filteredCatalog: VncExpertCatalogItem[];
  resolvedSelectedParameter: string | null;
  selectedCatalogItem?: VncExpertCatalogItem;
  selectedOption:
    | {
        value: VncAdvancedOptionValue;
        useAppPreference: boolean;
      }
    | undefined;
  selectedEffectiveValue: VncAdvancedOptionValue;
  updateExpertValue: (
    parameterKey: string,
    rawValue: unknown,
    options?: { useAppPreference?: boolean },
  ) => void;
  setSelectedParameter: (value: string | null) => void;
  vncAppPreferences: Record<string, string | number | boolean>;
};

export function VncEditorExpertPanel({
  draft,
  isEnglish,
  filterKeyword,
  setFilterKeyword,
  filteredCatalog,
  resolvedSelectedParameter,
  selectedCatalogItem,
  selectedOption,
  selectedEffectiveValue,
  updateExpertValue,
  setSelectedParameter,
  vncAppPreferences,
}: VncEditorExpertPanelProps) {
  return (
    <div className="grid min-h-[25rem] gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="app-surface-dense rounded-xl border border-[color:var(--theme-border-primary)] p-3">
        <Input
          value={filterKeyword}
          onChange={(event) => setFilterKeyword(event.target.value)}
          placeholder={isEnglish ? "Filter parameter" : "杩囨护鍙傛暟"}
        />
        <div className="mt-3 max-h-[22rem] overflow-y-auto rounded-lg border border-[color:var(--theme-border-primary)]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[color:var(--theme-bg-secondary)]">
              <tr>
                <th className="px-2 py-2">{isEnglish ? "Parameter" : "鍙傛暟"}</th>
                <th className="px-2 py-2">{isEnglish ? "Value" : "鍊?"}</th>
              </tr>
            </thead>
            <tbody>
              {filteredCatalog.map((item) => {
                const option = draft.vncAdvancedOptions[item.key];
                const mappedFieldValue =
                  item.mappedField !== undefined
                    ? (draft as unknown as Record<string, unknown>)[item.mappedField]
                    : undefined;
                const effectiveValue = option
                  ? resolveVncOptionValue(item.key, option, vncAppPreferences)
                  : mappedFieldValue !== undefined &&
                      (typeof mappedFieldValue === "string" ||
                        typeof mappedFieldValue === "number" ||
                        typeof mappedFieldValue === "boolean")
                    ? mappedFieldValue
                    : resolveVncOptionValue(item.key, undefined, vncAppPreferences);
                const selected = item.key === resolvedSelectedParameter;
                return (
                  <tr
                    key={item.key}
                    className={cn(
                      "cursor-pointer border-t border-[color:var(--theme-border-primary)]",
                      selected
                        ? "bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,var(--theme-bg-secondary)_88%)]"
                        : "hover:bg-[color:var(--theme-bg-hover)]",
                    )}
                    onClick={() => setSelectedParameter(item.key)}
                  >
                    <td className="px-2 py-2">
                      <div className="font-medium">{item.label}</div>
                      <div className="text-[10px] text-[color:var(--theme-text-secondary)]">
                        {item.key}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-[color:var(--theme-text-secondary)]">
                      {formatVncValue(effectiveValue)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="app-surface-dense rounded-xl border border-[color:var(--theme-border-primary)] p-3">
        {selectedCatalogItem ? (
          <div className="space-y-3">
            <div>
              <div className={connectionEditorTypography.sectionTitle}>
                {selectedCatalogItem.label}
              </div>
              <div className="text-xs text-[color:var(--theme-text-secondary)]">
                {selectedCatalogItem.key}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className={connectionEditorTypography.label}>
                {isEnglish ? "Value" : "鍊?"}
              </span>
              {selectedCatalogItem.valueType === "enum" ? (
                <select
                  value={String(selectedEffectiveValue)}
                  className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
                  onChange={(event) =>
                    updateExpertValue(selectedCatalogItem.key, event.target.value, {
                      useAppPreference: false,
                    })
                  }
                >
                  {selectedCatalogItem.enumValues?.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              ) : selectedCatalogItem.valueType === "boolean" ? (
                <select
                  value={String(Boolean(selectedEffectiveValue))}
                  className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
                  onChange={(event) =>
                    updateExpertValue(
                      selectedCatalogItem.key,
                      event.target.value === "true",
                      {
                        useAppPreference: false,
                      },
                    )
                  }
                >
                  <option value="true">{isEnglish ? "True" : "鏄?"}</option>
                  <option value="false">{isEnglish ? "False" : "鍚?"}</option>
                </select>
              ) : (
                <Input
                  value={String(selectedEffectiveValue)}
                  onChange={(event) =>
                    updateExpertValue(
                      selectedCatalogItem.key,
                      selectedCatalogItem.valueType === "number"
                        ? Number(event.target.value)
                        : event.target.value,
                      { useAppPreference: false },
                    )
                  }
                />
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={cn(
                  "rounded-full border px-3 py-1 text-xs",
                  selectedOption?.useAppPreference
                    ? "border-[color:var(--theme-accent-primary)] text-[color:var(--theme-text-primary)]"
                    : "border-[color:var(--theme-border-primary)] text-[color:var(--theme-text-secondary)]",
                )}
                onClick={() =>
                  updateExpertValue(
                    selectedCatalogItem.key,
                    selectedOption?.value ?? selectedEffectiveValue,
                    { useAppPreference: !selectedOption?.useAppPreference },
                  )
                }
              >
                {selectedOption?.useAppPreference
                  ? isEnglish
                    ? "Using app preference"
                    : "宸蹭娇鐢ㄥ簲鐢ㄥ亸濂?"
                  : isEnglish
                    ? "Use app preference"
                    : "浣跨敤搴旂敤鍋忓ソ"}
              </button>
              <button
                type="button"
                className="rounded-full border border-[color:var(--theme-border-primary)] px-3 py-1 text-xs text-[color:var(--theme-text-secondary)]"
                onClick={() =>
                  updateExpertValue(
                    selectedCatalogItem.key,
                    selectedCatalogItem.defaultValue,
                    {
                      useAppPreference: false,
                    },
                  )
                }
              >
                {isEnglish ? "Reset to parameter default" : "鎭㈠鍙傛暟榛樿鍊?"}
              </button>
            </div>

            <div className="rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_80%,transparent)] p-3 text-xs text-[color:var(--theme-text-secondary)]">
              {selectedCatalogItem.description}
            </div>
          </div>
        ) : (
          <div className="text-sm text-[color:var(--theme-text-secondary)]">
            {isEnglish ? "No parameter matched the filter." : "娌℃湁鍖归厤杩囨护鏉′欢鐨勫弬鏁般€?"}
          </div>
        )}
      </div>
    </div>
  );
}
