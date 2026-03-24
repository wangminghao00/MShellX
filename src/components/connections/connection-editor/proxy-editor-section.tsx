"use client";

import { Input } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import {
  connectionEditorUi,
  EditorCard,
  EditorField,
  type ProtocolSectionProps,
} from "./shared";

export function ProxyEditorSection({
  draft,
  setDraft,
  labels,
  isEnglish,
}: ProtocolSectionProps) {
  return (
    <EditorCard title={labels.proxy}>
      <div className={connectionEditorUi.fieldGrid}>
        <EditorField label={labels.proxyType}>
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
        </EditorField>

        <EditorField label={labels.proxyHost}>
          <Input
            value={draft.proxyHost}
            onChange={(event) =>
              setDraft((prev) => ({ ...prev, proxyHost: event.target.value }))
            }
            placeholder={isEnglish ? "proxy.internal.example" : "代理主机"}
            disabled={draft.proxyType === "none"}
          />
        </EditorField>

        <EditorField label={labels.proxyPort}>
          <Input
            type="number"
            min={1}
            max={65535}
            value={draft.proxyPort}
            onChange={(event) =>
              setDraft((prev) => ({ ...prev, proxyPort: Number(event.target.value) }))
            }
            disabled={draft.proxyType === "none"}
          />
        </EditorField>

        <EditorField label={labels.proxyUser}>
          <Input
            value={draft.proxyUsername}
            onChange={(event) =>
              setDraft((prev) => ({ ...prev, proxyUsername: event.target.value }))
            }
            placeholder={isEnglish ? "Optional username" : "可选用户名"}
            disabled={draft.proxyType === "none"}
          />
        </EditorField>

        <EditorField label={labels.proxyPassword} className="md:col-span-2">
          <Input
            type="password"
            value={draft.proxyPassword}
            onChange={(event) =>
              setDraft((prev) => ({ ...prev, proxyPassword: event.target.value }))
            }
            placeholder={isEnglish ? "Optional password" : "可选密码"}
            disabled={draft.proxyType === "none"}
          />
        </EditorField>
      </div>
    </EditorCard>
  );
}
