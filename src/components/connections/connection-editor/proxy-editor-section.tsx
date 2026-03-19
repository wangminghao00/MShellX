"use client";

import { Input } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { connectionEditorTypography, type ProtocolSectionProps } from "./shared";

export function ProxyEditorSection({
  draft,
  setDraft,
  labels,
  isEnglish,
}: ProtocolSectionProps) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {labels.proxyType}
          </span>
          <Select
            value={draft.proxyType}
            onValueChange={(value) =>
              setDraft((prev) => ({
                ...prev,
                proxyType: value as typeof prev.proxyType,
                proxyHost: value === "none" ? "" : prev.proxyHost,
                proxyPort: value === "none" ? 1080 : prev.proxyPort,
                proxyUsername: value === "none" ? "" : prev.proxyUsername,
                proxyPassword: value === "none" ? "" : prev.proxyPassword,
              }))
            }
          >
            <SelectTrigger className="h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{isEnglish ? "None" : "不使用"}</SelectItem>
              <SelectItem value="http">HTTP CONNECT</SelectItem>
              <SelectItem value="socks5">SOCKS5</SelectItem>
            </SelectContent>
          </Select>
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {labels.proxyHost}
          </span>
          <Input
            value={draft.proxyHost}
            onChange={(e) => setDraft((prev) => ({ ...prev, proxyHost: e.target.value }))}
            placeholder={isEnglish ? "proxy.internal.example" : "代理主机"}
            disabled={draft.proxyType === "none"}
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {labels.proxyPort}
          </span>
          <Input
            type="number"
            min={1}
            max={65535}
            value={draft.proxyPort}
            onChange={(e) => setDraft((prev) => ({ ...prev, proxyPort: Number(e.target.value) }))}
            disabled={draft.proxyType === "none"}
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {labels.proxyUser}
          </span>
          <Input
            value={draft.proxyUsername}
            onChange={(e) => setDraft((prev) => ({ ...prev, proxyUsername: e.target.value }))}
            placeholder={isEnglish ? "Optional username" : "可选用户名"}
            disabled={draft.proxyType === "none"}
          />
        </label>

        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>
            {labels.proxyPassword}
          </span>
          <Input
            type="password"
            value={draft.proxyPassword}
            onChange={(e) => setDraft((prev) => ({ ...prev, proxyPassword: e.target.value }))}
            placeholder={isEnglish ? "Optional password" : "可选密码"}
            disabled={draft.proxyType === "none"}
          />
        </label>
      </div>
    </div>
  );
}
