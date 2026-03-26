"use client";

import { Monitor, Network, Shield } from "lucide-react";
import { Input } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import {
  connectionEditorTypography,
  connectionEditorUi,
  EditorCard,
  EditorField,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";

interface WebrtcEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

export function WebrtcEditorSection({
  draft,
  setDraft,
  labels,
  isEnglish,
}: WebrtcEditorSectionProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-[20px] border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_20%,var(--theme-border-primary)_80%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_9%,var(--theme-bg-secondary)_91%)] px-4 py-3.5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--theme-text-secondary)]">
          {isEnglish ? "Pipeline" : "链路架构"}
        </div>
        <pre className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[color:var(--theme-text-primary)]">
{`GNOME (Wayland)
   ↓
PipeWire（视频流）
   ↓
服务端（H264 编码）
   ↓
WebSocket
   ↓
客户端（解码显示）`}
        </pre>
      </div>

      <EditorCard title={labels.general} icon={Monitor}>
        <div className={connectionEditorUi.fieldGrid}>
          <EditorField label={labels.name} required>
            <Input
              value={draft.name}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, name: event.target.value }))
              }
              placeholder="wayland-desktop"
            />
          </EditorField>

          <EditorField label={labels.host} required>
            <Input
              value={draft.host}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, host: event.target.value }))
              }
              placeholder="10.10.0.42"
            />
          </EditorField>

          <EditorField label={labels.port}>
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
          </EditorField>

          <EditorField label={labels.remark}>
            <Input
              value={draft.remark}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, remark: event.target.value }))
              }
              placeholder={isEnglish ? "Wayland desktop stream" : "Wayland 桌面流"}
            />
          </EditorField>
        </div>
      </EditorCard>

      <EditorCard title={labels.webrtc} icon={Network}>
        <div className={connectionEditorUi.fieldGrid}>
          <EditorField label={labels.webrtcDisplayServer}>
            <Input
              value={draft.webrtcDisplayServer}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  webrtcDisplayServer: event.target.value,
                }))
              }
              placeholder="GNOME (Wayland)"
            />
          </EditorField>

          <EditorField label={labels.webrtcCaptureSource}>
            <Input
              value={draft.webrtcCaptureSource}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  webrtcCaptureSource: event.target.value,
                }))
              }
              placeholder="PipeWire"
            />
          </EditorField>

          <EditorField label={labels.webrtcVideoCodec}>
            <Select
              value={draft.webrtcVideoCodec}
              onValueChange={(value) =>
                setDraft((prev) => ({ ...prev, webrtcVideoCodec: value }))
              }
            >
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="H264">H264</SelectItem>
                <SelectItem value="H265">H265</SelectItem>
                <SelectItem value="VP9">VP9</SelectItem>
                <SelectItem value="AV1">AV1</SelectItem>
              </SelectContent>
            </Select>
          </EditorField>

          <EditorField label={labels.webrtcTransport}>
            <Select
              value={draft.webrtcTransport}
              onValueChange={(value) =>
                setDraft((prev) => ({ ...prev, webrtcTransport: value }))
              }
            >
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="WebSocket">WebSocket</SelectItem>
                <SelectItem value="WebTransport">WebTransport</SelectItem>
                <SelectItem value="Custom">Custom</SelectItem>
              </SelectContent>
            </Select>
          </EditorField>

          <EditorField label={labels.webrtcWsPath} className="md:col-span-2">
            <Input
              value={draft.webrtcWsPath}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, webrtcWsPath: event.target.value }))
              }
              placeholder="/ws/desktop"
            />
          </EditorField>
        </div>
      </EditorCard>

      <EditorCard title={labels.authentication} icon={Shield}>
        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>
            {labels.webrtcAccessToken}
            <RequiredMark />
          </span>
          <Input
            type="password"
            value={draft.webrtcAccessToken}
            onChange={(event) =>
              setDraft((prev) => ({
                ...prev,
                webrtcAccessToken: event.target.value,
              }))
            }
            placeholder={isEnglish ? "Bearer / session token" : "Bearer / 会话令牌"}
          />
          <p className={connectionEditorTypography.hint}>
            {isEnglish
              ? "Used by the standalone viewer window to authenticate with the WebSocket desktop stream service."
              : "用于独立桌面窗口和 WebSocket 桌面流服务进行鉴权。"}
          </p>
        </label>
      </EditorCard>
    </div>
  );
}
