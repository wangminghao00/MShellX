"use client";

import { Input } from "@components/ui/input";
import { cn } from "@utils/cn";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import { useConfigStore } from "@stores/config/use-config-store";
import type { VncAdvancedOptionValue } from "@models/connections/connection-types";
import {
  resolveVncOptionValue,
} from "@models/connections/vnc-expert-catalog";
import {
  connectionEditorTypography,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";
import {
  AUTH_MODE_OPTIONS,
  ENCRYPTION_POLICY_OPTIONS,
  useVncEditorState,
} from "./use-vnc-editor-state";

interface VncEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

function parseVncLabels(value: string): string[] {
  return value
    .split(",")
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
}

function formatVncValue(value: VncAdvancedOptionValue): string {
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  return String(value);
}

export function VncEditorSection({
  activeSection,
  draft,
  setDraft,
  labels,
  checkboxClassName,
  isEnglish,
}: VncEditorSectionProps) {
  const vncAppPreferences = useConfigStore((state) => state.config.vncAppPreferences);
  const {
    filterKeyword,
    setFilterKeyword,
    filteredCatalog,
    resolvedSelectedParameter,
    selectedCatalogItem,
    selectedOption,
    selectedEffectiveValue,
    updateExpertValue,
    setSelectedParameter,
    activeTab,
    resolvedAuthMode,
    showUsername,
    showPassword,
    showUnsupportedAuthModeNotice,
  } = useVncEditorState({
    activeSection,
    draft,
    setDraft,
    vncAppPreferences,
  });

  return (
    <div className="space-y-4">
      {activeTab === "general" ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>{labels.name}<RequiredMark /></span>
              <Input
                value={draft.name}
                onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="vnc-console"
              />
            </label>

            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>VNC Server<RequiredMark /></span>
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
                  setDraft((prev) => ({
                    ...prev,
                    port: Number(event.target.value),
                  }))
                }
                placeholder={String(defaultPortByProtocol(draft.protocol))}
              />
            </label>

            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>{isEnglish ? "Labels" : "标签"}</span>
              <Input
                value={draft.vncLabels.join(", ")}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    vncLabels: parseVncLabels(event.target.value),
                  }))
                }
                placeholder={isEnglish ? "prod, db, private" : "prod, db, private"}
              />
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className={connectionEditorTypography.label}>{labels.remark}</span>
              <Input
                value={draft.remark}
                onChange={(event) => setDraft((prev) => ({ ...prev, remark: event.target.value }))}
                placeholder={isEnglish ? "Profile note" : "配置备注"}
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>
                {isEnglish ? "Encryption" : "加密策略"}
              </span>
              <select
                value={draft.vncEncryptionPolicy}
                className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    vncEncryptionPolicy: event.target.value as typeof prev.vncEncryptionPolicy,
                  }))
                }
              >
                {ENCRYPTION_POLICY_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {isEnglish ? item.en : item.zh}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>
                {isEnglish ? "Authentication" : "认证方式"}
              </span>
              <select
                value={resolvedAuthMode}
                className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    vncAuthMode: event.target.value as typeof prev.vncAuthMode,
                  }))
                }
              >
                {AUTH_MODE_OPTIONS.map((item) => (
                  <option
                    key={item.value}
                    value={item.value}
                    disabled={item.available === false}
                  >
                    {isEnglish
                      ? item.available === false
                        ? `${item.en} (Unavailable)`
                        : item.en
                      : item.available === false
                        ? `${item.zh}（未实现）`
                        : item.zh}
                  </option>
                ))}
              </select>
            </label>

            {showUsername ? (
              <label className="space-y-1.5">
                <span className={connectionEditorTypography.label}>{labels.username}</span>
                <Input
                  value={draft.username}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, username: event.target.value }))
                  }
                />
              </label>
            ) : null}

            {showPassword ? (
              <label className="space-y-1.5">
                <span className={connectionEditorTypography.label}>{labels.password}</span>
                <Input
                  type="password"
                  value={draft.password}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, password: event.target.value }))
                  }
                />
              </label>
            ) : null}

            <label className="space-y-1.5 sm:col-span-2">
              <span className={connectionEditorTypography.label}>{labels.vncTlsServerName}</span>
              <Input
                value={draft.vncTlsServerName}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, vncTlsServerName: event.target.value }))
                }
                placeholder={isEnglish ? "Optional TLS SNI override" : "可选 TLS SNI 覆盖"}
              />
            </label>

            <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body)}>
              <input
                type="checkbox"
                checked={draft.vncSharedSession}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    vncSharedSession: event.target.checked,
                  }))
                }
                className={checkboxClassName}
              />
              <span>{isEnglish ? "Allow shared session" : "允许共享会话"}</span>
            </label>

            <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body)}>
              <input
                type="checkbox"
                checked={draft.vncMapClipboard}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    vncMapClipboard: event.target.checked,
                  }))
                }
                className={checkboxClassName}
              />
              <span>{labels.mapClipboard}</span>
            </label>
          </div>

          {showUnsupportedAuthModeNotice ? (
            <div className="rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_82%,transparent)] px-3 py-2 text-sm text-[var(--theme-text-secondary)]">
              {isEnglish
                ? "This connection uses an auth mode that is not supported by the current UI. Saving will reset it to Auto."
                : "当前保存的认证方式尚未接入前端界面，保存时会自动回退为“自动”。"}
            </div>
          ) : null}
        </div>
      ) : null}

      {activeTab === "options" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>
              {isEnglish ? "Picture quality" : "图像质量"}
            </span>
            <select
              value={draft.vncPictureQuality}
              className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  vncPictureQuality: event.target.value as typeof prev.vncPictureQuality,
                }))
              }
            >
              <option value="auto">{isEnglish ? "Auto" : "自动"}</option>
              <option value="lossless">{isEnglish ? "Lossless" : "无损"}</option>
              <option value="high">{isEnglish ? "High" : "高"}</option>
              <option value="balanced">{isEnglish ? "Balanced" : "均衡"}</option>
              <option value="low">{isEnglish ? "Low" : "低"}</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{isEnglish ? "Scaling" : "缩放"}</span>
            <select
              value={draft.vncScalingMode}
              className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  vncScalingMode: event.target.value as typeof prev.vncScalingMode,
                }))
              }
            >
              <option value="fit">{isEnglish ? "Fit" : "适应"}</option>
              <option value="fill">{isEnglish ? "Fill" : "铺满"}</option>
              <option value="actual">{isEnglish ? "1:1" : "1:1"}</option>
              <option value="custom">{isEnglish ? "Custom" : "自定义"}</option>
            </select>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body)}>
            <input
              type="checkbox"
              checked={draft.vncViewOnly}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, vncViewOnly: event.target.checked }))
              }
              className={checkboxClassName}
            />
            <span>{labels.vncViewOnly}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body)}>
            <input
              type="checkbox"
              checked={draft.vncPreserveAspectRatio}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  vncPreserveAspectRatio: event.target.checked,
                }))
              }
              className={checkboxClassName}
            />
            <span>{isEnglish ? "Preserve aspect ratio" : "保持宽高比"}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body)}>
            <input
              type="checkbox"
              checked={draft.vncKeyPassthrough}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  vncKeyPassthrough: event.target.checked,
                }))
              }
              className={checkboxClassName}
            />
            <span>{isEnglish ? "Key pass-through" : "按键透传"}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body)}>
            <input
              type="checkbox"
              checked={draft.vncFullscreen}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, vncFullscreen: event.target.checked }))
              }
              className={checkboxClassName}
            />
            <span>{labels.fullscreen}</span>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.vncPreferredEncoding}</span>
            <select
              value={draft.vncPreferredEncoding}
              className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  vncPreferredEncoding: event.target.value as typeof prev.vncPreferredEncoding,
                }))
              }
            >
              <option value="auto">Auto</option>
              <option value="tight">Tight</option>
              <option value="zrle">ZRLE</option>
              <option value="hextile">Hextile</option>
              <option value="raw">Raw</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.vncCursorMode}</span>
            <select
              value={draft.vncCursorMode}
              className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  vncCursorMode: event.target.value as typeof prev.vncCursorMode,
                }))
              }
            >
              <option value="remote">{isEnglish ? "Remote cursor" : "远端光标"}</option>
              <option value="local">{isEnglish ? "Local cursor" : "本地光标"}</option>
              <option value="dot">{isEnglish ? "Dot cursor" : "点状光标"}</option>
            </select>
          </label>
        </div>
      ) : null}

      {activeTab === "expert" ? (
        <div className="grid min-h-[25rem] gap-4 xl:grid-cols-[minmax(18rem,2fr)_minmax(22rem,3fr)]">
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
                  <div className={connectionEditorTypography.sectionTitle}>{selectedCatalogItem.label}</div>
                  <div className="text-xs text-[color:var(--theme-text-secondary)]">
                    {selectedCatalogItem.key}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className={connectionEditorTypography.label}>{isEnglish ? "Value" : "值"}</span>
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
                        updateExpertValue(selectedCatalogItem.key, event.target.value === "true", {
                          useAppPreference: false,
                        })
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
                      updateExpertValue(selectedCatalogItem.key, selectedCatalogItem.defaultValue, {
                        useAppPreference: false,
                      })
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
                {isEnglish ? "No parameter matched the filter." : "没有匹配过滤条件的参数。"}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
