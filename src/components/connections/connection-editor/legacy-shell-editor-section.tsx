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

interface LegacyShellEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

export function LegacyShellEditorSection({ draft, setDraft, labels, isEnglish }: LegacyShellEditorSectionProps) {
  const title = draft.protocol === "rlogin" ? labels.rlogin : labels.telnet;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.name}<RequiredMark /></span>
          <Input value={draft.name} onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))} placeholder={draft.protocol === "rlogin" ? "legacy-unix-01" : "telnet-console-01"} />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.host}<RequiredMark /></span>
          <Input value={draft.host} onChange={(e) => setDraft((prev) => ({ ...prev, host: e.target.value }))} placeholder="192.168.1.20" />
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
          <Input value={draft.username} onChange={(e) => setDraft((prev) => ({ ...prev, username: e.target.value }))} placeholder={draft.protocol === "rlogin" ? "oracle" : "admin"} />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.password}</span>
          <Input type="password" value={draft.password} onChange={(e) => setDraft((prev) => ({ ...prev, password: e.target.value }))} placeholder={isEnglish ? "Leave empty to enter password during login" : "留空时在登录阶段输入密码"} />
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
                <SelectItem value="utf-8">UTF-8</SelectItem>
                <SelectItem value="gbk">GBK</SelectItem>
                <SelectItem value="latin1">Latin-1</SelectItem>
                <SelectItem value="cp437">CP437</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.terminalType}</span>
            <Input value={draft.terminalType} onChange={(e) => setDraft((prev) => ({ ...prev, terminalType: e.target.value }))} placeholder="xterm" />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.startupCommand}</span>
            <Input value={draft.startupCommand} onChange={(e) => setDraft((prev) => ({ ...prev, startupCommand: e.target.value }))} placeholder={isEnglish ? "Login command or macro" : "登录命令或宏"} />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.remark}</span>
            <Input value={draft.remark} onChange={(e) => setDraft((prev) => ({ ...prev, remark: e.target.value }))} placeholder={isEnglish ? "Legacy terminal profile note" : "传统终端配置备注"} />
          </label>
        </div>
      </div>
    </div>
  );
}
