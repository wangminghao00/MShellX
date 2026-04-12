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
            ? labels.moshClientDetected
            : labels.moshClientMissing}
        </div>
        <div className="mt-1 text-[color:var(--theme-text-secondary)]">
          {moshClientAvailable
            ? (moshClientPath
                ? labels.moshClientDetectedPath.replace("{path}", moshClientPath)
                : labels.moshClientResolved)
            : labels.moshClientInstallHint}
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
            placeholder={labels.moshNamePlaceholder}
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
            placeholder={labels.moshHostPlaceholder}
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
            placeholder={labels.rootUsernamePlaceholder}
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
            placeholder={labels.moshPasswordPlaceholder}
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
                  placeholder={labels.moshPrivateKeyPlaceholder}
                />
              </label>
              <label className="space-y-1.5">
                <span
                  className={connectionEditorTypography.label}
                >
                  {labels.keyPassphrase}
                </span>
                <Input
                  type="password"
                  value={draft.privateKeyPassphrase}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, privateKeyPassphrase: e.target.value }))
                  }
                  placeholder={labels.keyPassphrasePlaceholder}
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
                  {labels.moshPredictAdaptive}
                </SelectItem>
                <SelectItem value="always">
                  {labels.moshPredictAlways}
                </SelectItem>
                <SelectItem value="never">
                  {labels.moshPredictNever}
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
              placeholder={labels.moshServerCommandPlaceholder}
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
            placeholder={labels.moshTerminalTypePlaceholder}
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
              placeholder={labels.moshUdpPortRangePlaceholder}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
