"use client";

import { Input } from "@components/ui/input";
import { cn } from "@utils/cn";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import type {
  VncAuthMode,
  VncBandwidthMode,
  VncLaunchWindowMode,
  VncScalingMode,
  VncSecurityPolicy,
  VncSessionPreset,
} from "@models/connections/connection-types";
import {
  connectionEditorTypography,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";

interface VncEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

const AUTH_MODE_OPTIONS: Array<{ value: VncAuthMode; en: string; zh: string }> = [
  { value: "auto", en: "Auto", zh: "自动" },
  { value: "none", en: "None", zh: "无认证" },
  { value: "vncPassword", en: "VNC Password", zh: "VNC 密码" },
  { value: "userPass", en: "Username + Password", zh: "用户名 + 密码" },
  { value: "realvncRa2", en: "RealVNC RA2", zh: "RealVNC RA2" },
  { value: "realvncRa2ne", en: "RealVNC RA2ne", zh: "RealVNC RA2ne" },
  { value: "ultraMsLogonII", en: "UltraVNC MSLogon II", zh: "UltraVNC MSLogon II" },
  { value: "appleArd", en: "Apple ARD", zh: "Apple ARD" },
];

const SECURITY_POLICY_OPTIONS: Array<{ value: VncSecurityPolicy; en: string; zh: string }> = [
  { value: "serverChoice", en: "Server choice", zh: "服务器决定" },
  { value: "preferEncrypted", en: "Prefer encrypted", zh: "优先加密" },
  { value: "requireEncrypted", en: "Require encrypted", zh: "必须加密" },
  { value: "requireX509", en: "Require X509", zh: "必须 X509" },
  { value: "preferUnencrypted", en: "Prefer unencrypted", zh: "优先非加密" },
];

const LAUNCH_WINDOW_OPTIONS: Array<{ value: VncLaunchWindowMode; en: string; zh: string }> = [
  { value: "normal", en: "Normal", zh: "普通" },
  { value: "maximized", en: "Maximized", zh: "最大化" },
];

const SCALING_OPTIONS: Array<{ value: VncScalingMode; en: string; zh: string }> = [
  { value: "fit", en: "Fit", zh: "适应" },
  { value: "fill", en: "Fill", zh: "铺满" },
  { value: "actual", en: "1:1", zh: "1:1" },
  { value: "custom", en: "Custom", zh: "自定义" },
];

const CURSOR_OPTIONS = [
  { value: "remote", en: "Remote cursor", zh: "远端光标" },
  { value: "local", en: "Local cursor", zh: "本地光标" },
  { value: "dot", en: "Dot cursor", zh: "点状光标" },
] as const;

const PRESET_OPTIONS: Array<{ value: VncSessionPreset; en: string; zh: string }> = [
  { value: "lan1080p60", en: "LAN 1080p60", zh: "局域网 1080p60" },
  { value: "qhd60", en: "QHD 60", zh: "QHD 60" },
  { value: "wanBalanced", en: "WAN Balanced", zh: "广域网平衡" },
  { value: "custom", en: "Custom", zh: "自定义" },
];

const BANDWIDTH_OPTIONS: Array<{ value: VncBandwidthMode; en: string; zh: string }> = [
  { value: "auto", en: "Auto", zh: "自动" },
  { value: "manual", en: "Manual", zh: "手动" },
  { value: "unlimited", en: "Unlimited", zh: "不限" },
];

const ENCODING_OPTIONS = ["auto", "tight", "zrle", "hextile", "raw"] as const;
const COLOR_OPTIONS = ["full", "high", "medium", "low"] as const;

function parseLabels(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function applyPreset(
  preset: VncSessionPreset,
  setDraft: VncEditorSectionProps["setDraft"],
) {
  setDraft((current) => {
    if (preset === "custom") {
      return { ...current, vncSessionPreset: "custom" };
    }

    if (preset === "lan1080p60") {
      return {
        ...current,
        vncSessionPreset: preset,
        vncTargetFps: 60,
        vncBandwidthMode: "unlimited",
        vncBandwidthLimitKib: 0,
        vncPreferredEncoding: "hextile",
        vncCompressionLevel: 2,
        vncQualityLevel: 8,
      };
    }

    if (preset === "qhd60") {
      return {
        ...current,
        vncSessionPreset: preset,
        vncTargetFps: 60,
        vncBandwidthMode: "unlimited",
        vncBandwidthLimitKib: 0,
        vncPreferredEncoding: "zrle",
        vncCompressionLevel: 4,
        vncQualityLevel: 8,
      };
    }

    return {
      ...current,
      vncSessionPreset: preset,
      vncTargetFps: 30,
      vncBandwidthMode: "auto",
      vncBandwidthLimitKib: 0,
      vncPreferredEncoding: "tight",
      vncCompressionLevel: 7,
      vncQualityLevel: 6,
    };
  });
}

function markPerformanceCustom(
  setDraft: VncEditorSectionProps["setDraft"],
  update: (prev: VncEditorSectionProps["draft"]) => VncEditorSectionProps["draft"],
) {
  setDraft((prev) => ({
    ...update(prev),
    vncSessionPreset: "custom",
  }));
}

function showUsernameField(authMode: VncAuthMode) {
  return (
    authMode === "userPass" ||
    authMode === "realvncRa2" ||
    authMode === "realvncRa2ne" ||
    authMode === "ultraMsLogonII" ||
    authMode === "appleArd"
  );
}

function showPasswordField(authMode: VncAuthMode) {
  return authMode !== "none";
}

function SelectField<T extends string>(props: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; en: string; zh: string }>;
  isEnglish: boolean;
}) {
  const { value, onChange, options, isEnglish } = props;
  return (
    <select
      value={value}
      className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
      onChange={(event) => onChange(event.target.value as T)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {isEnglish ? option.en : option.zh}
        </option>
      ))}
    </select>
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
  if (activeSection === "vncGeneral") {
    return (
      <div className="space-y-4">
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
              VNC Server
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

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>
              {isEnglish ? "Labels" : "标签"}
            </span>
            <Input
              value={draft.vncLabels.join(", ")}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, vncLabels: parseLabels(event.target.value) }))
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
      </div>
    );
  }

  if (activeSection === "vncSecurity") {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>
              {isEnglish ? "Authentication" : "认证方式"}
            </span>
            <SelectField
              value={draft.vncAuthMode}
              onChange={(value) => setDraft((prev) => ({ ...prev, vncAuthMode: value }))}
              options={AUTH_MODE_OPTIONS}
              isEnglish={isEnglish}
            />
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>
              {isEnglish ? "Security Policy" : "安全策略"}
            </span>
            <SelectField
              value={draft.vncSecurityPolicy}
              onChange={(value) =>
                setDraft((prev) => ({ ...prev, vncSecurityPolicy: value }))
              }
              options={SECURITY_POLICY_OPTIONS}
              isEnglish={isEnglish}
            />
          </label>

          {showUsernameField(draft.vncAuthMode) ? (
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

          {showPasswordField(draft.vncAuthMode) ? (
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
        </div>
      </div>
    );
  }

  if (activeSection === "vncViewer") {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>
              {isEnglish ? "Launch Window" : "窗口启动模式"}
            </span>
            <SelectField
              value={draft.vncLaunchWindowMode}
              onChange={(value) =>
                setDraft((prev) => ({ ...prev, vncLaunchWindowMode: value }))
              }
              options={LAUNCH_WINDOW_OPTIONS}
              isEnglish={isEnglish}
            />
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>
              {isEnglish ? "Scaling" : "缩放模式"}
            </span>
            <SelectField
              value={draft.vncScalingMode}
              onChange={(value) => setDraft((prev) => ({ ...prev, vncScalingMode: value }))}
              options={SCALING_OPTIONS}
              isEnglish={isEnglish}
            />
          </label>

          {draft.vncScalingMode === "custom" ? (
            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>
                {isEnglish ? "Scale Percent" : "缩放百分比"}
              </span>
              <Input
                type="number"
                min={25}
                max={300}
                value={draft.vncScalePercent}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    vncScalePercent: Number(event.target.value),
                  }))
                }
              />
            </label>
          ) : null}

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
              {CURSOR_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {isEnglish ? option.en : option.zh}
                </option>
              ))}
            </select>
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
              checked={draft.vncSharedSession}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, vncSharedSession: event.target.checked }))
              }
              className={checkboxClassName}
            />
            <span>{labels.vncSharedSession}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body)}>
            <input
              type="checkbox"
              checked={draft.vncMapClipboard}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, vncMapClipboard: event.target.checked }))
              }
              className={checkboxClassName}
            />
            <span>{labels.mapClipboard}</span>
          </label>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {isEnglish ? "Session Preset" : "会话预设"}
          </span>
          <SelectField
            value={draft.vncSessionPreset}
            onChange={(value) => applyPreset(value, setDraft)}
            options={PRESET_OPTIONS}
            isEnglish={isEnglish}
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {isEnglish ? "Bandwidth Mode" : "带宽模式"}
          </span>
          <SelectField
            value={draft.vncBandwidthMode}
            onChange={(value) =>
              markPerformanceCustom(setDraft, (prev) => ({
                ...prev,
                vncBandwidthMode: value,
                vncBandwidthLimitKib: value === "manual" ? prev.vncBandwidthLimitKib : 0,
              }))
            }
            options={BANDWIDTH_OPTIONS}
            isEnglish={isEnglish}
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {isEnglish ? "Target FPS" : "目标 FPS"}
          </span>
          <Input
            type="number"
            min={1}
            max={60}
            value={draft.vncTargetFps}
            onChange={(event) =>
              markPerformanceCustom(setDraft, (prev) => ({
                ...prev,
                vncTargetFps: Number(event.target.value),
              }))
            }
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {isEnglish ? "Bandwidth Limit (KiB/s)" : "带宽上限 (KiB/s)"}
          </span>
          <Input
            type="number"
            min={0}
            value={draft.vncBandwidthLimitKib}
            disabled={draft.vncBandwidthMode !== "manual"}
            onChange={(event) =>
              markPerformanceCustom(setDraft, (prev) => ({
                ...prev,
                vncBandwidthLimitKib: Number(event.target.value),
              }))
            }
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.vncPreferredEncoding}</span>
          <select
            value={draft.vncPreferredEncoding}
            className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
            onChange={(event) =>
              markPerformanceCustom(setDraft, (prev) => ({
                ...prev,
                vncPreferredEncoding: event.target.value as typeof prev.vncPreferredEncoding,
              }))
            }
          >
            {ENCODING_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.vncColorLevel}</span>
          <select
            value={draft.vncColorLevel}
            className="h-10 w-full rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-sm"
            onChange={(event) =>
              markPerformanceCustom(setDraft, (prev) => ({
                ...prev,
                vncColorLevel: event.target.value as typeof prev.vncColorLevel,
              }))
            }
          >
            {COLOR_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.vncCompressionLevel}</span>
          <Input
            type="number"
            min={0}
            max={9}
            value={draft.vncCompressionLevel}
            onChange={(event) =>
              markPerformanceCustom(setDraft, (prev) => ({
                ...prev,
                vncCompressionLevel: Number(event.target.value),
              }))
            }
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.vncQualityLevel}</span>
          <Input
            type="number"
            min={0}
            max={9}
            value={draft.vncQualityLevel}
            onChange={(event) =>
              markPerformanceCustom(setDraft, (prev) => ({
                ...prev,
                vncQualityLevel: Number(event.target.value),
              }))
            }
          />
        </label>
      </div>
    </div>
  );
}
