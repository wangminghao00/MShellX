"use client";

import { cn } from "@utils/cn";
import { Input } from "@components/ui/input";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import {
  connectionEditorTypography,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";
import { TERMINAL_ENCODING_OPTIONS, TERMINAL_TYPE_OPTIONS } from "./terminal-option-data";

interface LegacyShellEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

export function LegacyShellEditorSection({ draft, setDraft, labels }: LegacyShellEditorSectionProps) {
  const title = draft.protocol === "rlogin" ? labels.rlogin : labels.telnet;
  const terminalTypeListId = `legacy-shell-terminal-type-options-${draft.protocol}`;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.name}<RequiredMark /></span>
          <Input
            value={draft.name}
            onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
            placeholder={
              draft.protocol === "rlogin"
                ? labels.legacyRloginNamePlaceholder
                : labels.legacyTelnetNamePlaceholder
            }
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.host}<RequiredMark /></span>
          <Input
            value={draft.host}
            onChange={(e) => setDraft((prev) => ({ ...prev, host: e.target.value }))}
            placeholder={labels.legacyHostPlaceholder}
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.port}</span>
          <Input
            type="number"
            min={1}
            max={65535}
            value={draft.port}
            onChange={(e) => setDraft((prev) => ({ ...prev, port: Number(e.target.value) }))}
            placeholder={String(defaultPortByProtocol(draft.protocol))}
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.username}<RequiredMark /></span>
          <Input
            value={draft.username}
            onChange={(e) => setDraft((prev) => ({ ...prev, username: e.target.value }))}
            placeholder={
              draft.protocol === "rlogin"
                ? labels.legacyRloginUsernamePlaceholder
                : labels.legacyTelnetUsernamePlaceholder
            }
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.password}</span>
          <Input type="password" value={draft.password} onChange={(e) => setDraft((prev) => ({ ...prev, password: e.target.value }))} placeholder={labels.legacyPasswordDeferredPlaceholder} />
        </label>
      </div>

      <div className="border-t border-[var(--theme-border)] pt-4">
        <h4 className={cn("mb-3", connectionEditorTypography.sectionTitle, "text-[var(--theme-text-primary)]")}>{title}</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.terminalEncoding}</span>
            <Select value={draft.terminalEncoding} onValueChange={(value) => setDraft((prev) => ({ ...prev, terminalEncoding: value }))}>
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TERMINAL_ENCODING_OPTIONS.legacyShell.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.terminalType}</span>
            <Input
              value={draft.terminalType}
              onChange={(e) => setDraft((prev) => ({ ...prev, terminalType: e.target.value }))}
              list={terminalTypeListId}
              placeholder={labels.legacyTerminalTypePlaceholder}
            />
            <datalist id={terminalTypeListId}>
              {TERMINAL_TYPE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value} />
              ))}
            </datalist>
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.startupCommand}</span>
            <Input value={draft.startupCommand} onChange={(e) => setDraft((prev) => ({ ...prev, startupCommand: e.target.value }))} placeholder={labels.legacyStartupCommandPlaceholder} />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.legacyLoginMode}</span>
            <Select
              value={draft.legacyLoginMode}
              onValueChange={(value) =>
                setDraft((prev) => ({
                  ...prev,
                  legacyLoginMode: value as typeof prev.legacyLoginMode,
                }))
              }
            >
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="interactive">
                  {labels.legacyLoginModeInteractive}
                </SelectItem>
                <SelectItem value="autoPrompt">
                  {labels.legacyLoginModeAutoPrompt}
                </SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.remark}</span>
            <Input value={draft.remark} onChange={(e) => setDraft((prev) => ({ ...prev, remark: e.target.value }))} placeholder={labels.legacyRemarkPlaceholder} />
          </label>
        </div>
      </div>
    </div>
  );
}
