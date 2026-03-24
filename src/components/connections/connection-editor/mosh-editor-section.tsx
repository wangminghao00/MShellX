"use client";

import { cn } from "@utils/cn";
import { Input } from "@components/ui/input";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import { useHostEnvironmentStore } from "@stores/system/use-host-environment-store";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import {
  connectionEditorTypography,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";

interface MoshEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

export function MoshEditorSection({
  draft,
  setDraft,
  labels,
  isEnglish,
}: MoshEditorSectionProps) {
  const hostEnvironment = useHostEnvironmentStore((state) => state.environment);
  const moshClientAvailable = hostEnvironment.hostTools.moshClientAvailable;
  const moshClientPath = hostEnvironment.hostTools.moshClientPath?.trim() || "";

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "rounded-xl border px-3 py-2.5 text-xs leading-5",
          moshClientAvailable
            ? "border-[color:color-mix(in_srgb,var(--theme-success)_28%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_10%,transparent)] text-[color:var(--theme-text-primary)]"
            : "border-[color:color-mix(in_srgb,var(--theme-warning)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_10%,transparent)] text-[color:var(--theme-text-primary)]",
        )}
      >
        <div className="font-medium">
          {moshClientAvailable
            ? (isEnglish ? "Local MOSH client detected." : "已检测到本机 MOSH 客户端。")
            : (isEnglish ? "Local MOSH client not detected yet." : "尚未检测到本机 MOSH 客户端。")}
        </div>
        <div className="mt-1 text-[color:var(--theme-text-secondary)]">
          {moshClientAvailable
            ? (moshClientPath
                ? (isEnglish
                    ? `Detected path: ${moshClientPath}`
                    : `检测路径：${moshClientPath}`)
                : (isEnglish
                    ? "The app can resolve a MOSH executable on this host."
                    : "应用可在当前主机上解析到 MOSH 可执行文件。"))
            : (isEnglish
                ? "Install mosh-client or set MSHELLX_MOSH_CLIENT_PATH before using MOSH sessions."
                : "使用 MOSH 会话前，请先安装 mosh-client，或设置 MSHELLX_MOSH_CLIENT_PATH。")}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span
            className={connectionEditorTypography.label}
          >
            {labels.name}
            <RequiredMark />
          </span>
          <Input
            value={draft.name}
            onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="mosh-edge-01"
          />
        </label>

        <label className="space-y-1.5">
          <span
            className={connectionEditorTypography.label}
          >
            {labels.host}
            <RequiredMark />
          </span>
          <Input
            value={draft.host}
            onChange={(e) => setDraft((prev) => ({ ...prev, host: e.target.value }))}
            placeholder="203.0.113.10"
          />
        </label>

        <label className="space-y-1.5">
          <span
            className={connectionEditorTypography.label}
          >
            {labels.port}
          </span>
          <Input
            type="number"
            min={1}
            max={65535}
            value={draft.port}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, port: Number(e.target.value) }))
            }
            placeholder={String(defaultPortByProtocol(draft.protocol))}
          />
        </label>

        <label className="space-y-1.5">
          <span
            className={connectionEditorTypography.label}
          >
            {labels.moshSshPort}
          </span>
          <Input
            type="number"
            min={1}
            max={65535}
            value={draft.moshSshPort}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                moshSshPort: Number(e.target.value),
              }))
            }
            placeholder={String(defaultPortByProtocol("ssh"))}
          />
        </label>

        <label className="space-y-1.5">
          <span
            className={connectionEditorTypography.label}
          >
            {labels.username}
            <RequiredMark />
          </span>
          <Input
            value={draft.username}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, username: e.target.value }))
            }
            placeholder="root"
          />
        </label>

        <label className="space-y-1.5">
          <span
            className={connectionEditorTypography.label}
          >
            {labels.password}
          </span>
          <Input
            type={draft.sshAuthMode === "privateKey" ? "text" : "password"}
            value={draft.password}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, password: e.target.value }))
            }
            placeholder={
              isEnglish
                ? "Leave empty when private key auth is used"
                : "使用私钥认证时可留空"
            }
          />
        </label>
      </div>

      <div className="border-t border-[var(--theme-border)] pt-4">
        <h4
          className={cn(
            "mb-3",
            connectionEditorTypography.sectionTitle,
            "text-[var(--theme-text-primary)]",
          )}
        >
          {labels.authentication}
        </h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span
              className={connectionEditorTypography.label}
            >
              {labels.authMode}
            </span>
            <Select
              value={draft.sshAuthMode}
              onValueChange={(value) =>
                setDraft((prev) => ({
                  ...prev,
                  sshAuthMode: value as typeof prev.sshAuthMode,
                }))
              }
            >
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="password">{labels.authPassword}</SelectItem>
                <SelectItem value="privateKey">{labels.authPrivateKey}</SelectItem>
              </SelectContent>
            </Select>
          </label>

          {draft.sshAuthMode === "privateKey" ? (
            <>
              <label className="space-y-1.5 sm:col-span-2">
                <span
                  className={connectionEditorTypography.label}
                >
                  {labels.privateKey}
                </span>
                <textarea
                  value={draft.privateKey}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, privateKey: e.target.value }))
                  }
                  className="min-h-24 w-full rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-secondary)] px-3 py-2 text-sm text-[var(--theme-text-primary)] outline-none transition-all focus:border-[var(--theme-accent-primary)]"
                  placeholder={
                    isEnglish
                      ? "Paste private key used to bootstrap Mosh over SSH"
                      : "粘贴用于 SSH 引导 Mosh 的私钥"
                  }
                />
              </label>
              <label className="space-y-1.5">
                <span
                  className={connectionEditorTypography.label}
                >
                  {isEnglish ? "Key Passphrase" : "私钥口令"}
                </span>
                <Input
                  type="password"
                  value={draft.privateKeyPassphrase}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, privateKeyPassphrase: e.target.value }))
                  }
                  placeholder={isEnglish ? "Optional encrypted key passphrase" : "加密私钥口令（可选）"}
                />
              </label>
            </>
          ) : null}

          <label className="space-y-1.5">
            <span
              className={connectionEditorTypography.label}
            >
              {labels.moshPredictMode}
            </span>
            <Select
              value={draft.moshPredictMode}
              onValueChange={(value) =>
                setDraft((prev) => ({
                  ...prev,
                  moshPredictMode: value as typeof prev.moshPredictMode,
                }))
              }
            >
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="adaptive">
                  {isEnglish ? "Adaptive" : "自适应"}
                </SelectItem>
                <SelectItem value="always">
                  {isEnglish ? "Always" : "始终开启"}
                </SelectItem>
                <SelectItem value="never">
                  {isEnglish ? "Never" : "禁用"}
                </SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span
              className={connectionEditorTypography.label}
            >
              {labels.moshServerCommand}
            </span>
            <Input
              value={draft.moshServerCommand}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  moshServerCommand: e.target.value,
                }))
              }
              placeholder={
                isEnglish
                  ? "Custom mosh-server command"
                  : "自定义 mosh-server 启动命令"
              }
            />
          </label>

          <label className="space-y-1.5">
            <span
              className={connectionEditorTypography.label}
            >
              {labels.terminalType}
            </span>
            <Input
              value={draft.terminalType}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, terminalType: e.target.value }))
              }
              placeholder="xterm-256color"
            />
          </label>

          <label className="space-y-1.5">
            <span
              className={connectionEditorTypography.label}
            >
              {labels.sshKeepaliveSeconds}
            </span>
            <Input
              type="number"
              min={0}
              max={3600}
              value={draft.sshKeepaliveSeconds}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  sshKeepaliveSeconds: Number(e.target.value),
                }))
              }
            />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span
              className={connectionEditorTypography.label}
            >
              {labels.moshUdpPortRange}
            </span>
            <Input
              value={draft.moshUdpPortRange}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  moshUdpPortRange: e.target.value,
                }))
              }
              placeholder={
                isEnglish
                  ? "UDP port range: 60000:61000"
                  : "UDP 端口范围：60000:61000"
              }
            />
          </label>
        </div>
      </div>
    </div>
  );
}
