"use client";

import { Input } from "@components/ui/input";
import { cn } from "@utils/cn";
import {
  formatVncValue,
  resolveSelectedVncEffectiveValue,
} from "./vnc-editor-section-helpers";
import { connectionEditorTypography } from "./shared";

type VncExpertPanelProps = {
  isEnglish: boolean;
  filterKeyword: string;
  setFilterKeyword: (value: string) => void;
  filteredCatalog: Array<{
    key: string;
    label: string;
    description: string;
    valueType: "string" | "number" | "boolean" | "enum";
    enumValues?: string[];
    mappedField?: string;
    defaultValue: string | number | boolean;
  }>;
  resolvedSelectedParameter: string | null;
  setSelectedParameter: (value: string) => void;
  draft: Record<string, unknown> & {
    vncAdvancedOptions: Record<
      string,
      {
        value: string | number | boolean;
        useAppPreference: boolean;
      }
    >;
  };
  vncAppPreferences: Record<string, string | number | boolean>;
  selectedCatalogItem?: {
    key: string;
    label: string;
    description: string;
    valueType: "string" | "number" | "boolean" | "enum";
    enumValues?: string[];
    defaultValue: string | number | boolean;
  };
  selectedOption?: {
    value: string | number | boolean;
    useAppPreference: boolean;
  };
  selectedEffectiveValue: string | number | boolean;
  updateExpertValue: (
    parameterKey: string,
    rawValue: unknown,
    options?: { useAppPreference?: boolean },
  ) => void;
};

export function VncExpertPanel({
  isEnglish,
  filterKeyword,
  setFilterKeyword,
  filteredCatalog,
  resolvedSelectedParameter,
  setSelectedParameter,
  draft,
  vncAppPreferences,
  selectedCatalogItem,
  selectedOption,
  selectedEffectiveValue,
  updateExpertValue,
}: VncExpertPanelProps) {
  return (
    <div className="grid min-h-[25rem] gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="app-surface-dense rounded-xl border border-[color:var(--theme-border-primary)] p-3">
        <Input
          value={filterKeyword}
          onChange={(event) => setFilterKeyword(event.target.value)}
          placeholder={isEnglish ? "Filter parameter" : "过滤参数"}
        />
        <div className="mt-3 max-h-[22rem] overflow-y-auto rounded-lg border border-[color:var(--theme-border-primary)]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[color:var(--theme-bg-secondary)]">
              <tr>
                <th className="px-2 py-2">{isEnglish ? "Parameter" : "参数"}</th>
                <th className="px-2 py-2">{isEnglish ? "Value" : "值"}</th>
              </tr>
            </thead>
            <tbody>
              {filteredCatalog.map((item) => {
                const option = draft.vncAdvancedOptions[item.key];
                const mappedFieldValue =
                  item.mappedField !== undefined
                    ? draft[item.mappedField]
                    : undefined;
                const effectiveValue = option
                  ? resolveSelectedVncEffectiveValue({
                      parameterKey: item.key,
                      selectedOption: option,
                      selectedMappedFieldValue: mappedFieldValue,
                      vncAppPreferences,
                    })
                  : resolveSelectedVncEffectiveValue({
                      parameterKey: item.key,
                      selectedMappedFieldValue: mappedFieldValue,
                      vncAppPreferences,
                    });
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
                {isEnglish ? "Value" : "值"}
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
                  <option value="true">{isEnglish ? "True" : "是"}</option>
                  <option value="false">{isEnglish ? "False" : "否"}</option>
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
                    : "已使用应用偏好"
                  : isEnglish
                    ? "Use app preference"
                    : "使用应用偏好"}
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
                {isEnglish ? "Reset to parameter default" : "恢复参数默认值"}
              </button>
            </div>

            <div className="rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_80%,transparent)] p-3 text-xs text-[color:var(--theme-text-secondary)]">
              {selectedCatalogItem.description}
            </div>
          </div>
        ) : (
          <div className="text-sm text-[color:var(--theme-text-secondary)]">
            {isEnglish
              ? "No parameter matched the filter."
              : "没有匹配过滤条件的参数。"}
          </div>
        )}
      </div>
    </div>
  );
}
