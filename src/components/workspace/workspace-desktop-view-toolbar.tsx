"use client";

import { Camera, Expand, Pause, Play, RefreshCcw, RotateCcw, Video } from "lucide-react";
import { Button } from "@components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import type { DesktopPerformanceProfile, DesktopSessionSnapshot } from "@services/api/desktop-sessions";
import { PROFILE_OPTIONS } from "./workspace-desktop-view-helpers";

type WorkspaceDesktopViewToolbarProps = {
  profile: DesktopPerformanceProfile;
  text: Record<string, string>;
  t: (key: string, params?: Record<string, string | number>) => string;
  sessionId: string;
  protocol: "vnc" | "rdp";
  snapshot: DesktopSessionSnapshot | null;
  displayPaused: boolean;
  isRecording: boolean;
  onProfileChange: (value: DesktopPerformanceProfile) => void;
  onRefresh: () => void;
  onFullRefresh: () => void;
  onTogglePause: () => void;
  onToggleFullscreen: () => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onScreenshot: () => void;
  onToggleRecording: () => void;
};

export function WorkspaceDesktopViewToolbar({
  profile,
  text,
  t,
  displayPaused,
  isRecording,
  snapshot,
  onProfileChange,
  onRefresh,
  onFullRefresh,
  onTogglePause,
  onToggleFullscreen,
  onReconnect,
  onDisconnect,
  onScreenshot,
  onToggleRecording,
}: WorkspaceDesktopViewToolbarProps) {
  return (
    <div className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={profile} onValueChange={(value) => onProfileChange(value as DesktopPerformanceProfile)}>
          <SelectTrigger className="h-9 w-48 rounded-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PROFILE_OPTIONS.map(([value, key]) => (
              <SelectItem key={value} value={value}>{t(key)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onRefresh}>
          <RefreshCcw className="mr-2 h-4 w-4" />{text.refresh}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onFullRefresh}>
          <RotateCcw className="mr-2 h-4 w-4" />{text.full}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onTogglePause}>
          {displayPaused ? <Play className="mr-2 h-4 w-4" /> : <Pause className="mr-2 h-4 w-4" />}
          {displayPaused ? text.resume : text.pause}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onToggleFullscreen}>
          <Expand className="mr-2 h-4 w-4" />{text.fullscreen}
        </Button>
        <Button size="sm" variant="outline" className="rounded-full" onClick={onReconnect}>
          {text.reconnect}
        </Button>
        <Button size="sm" variant="outline" className="rounded-full" onClick={onDisconnect}>
          {text.disconnect}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onScreenshot}>
          <Camera className="mr-2 h-4 w-4" />{text.screenshot}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onToggleRecording}>
          <Video className="mr-2 h-4 w-4" />{isRecording ? text.stop : text.record}
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-[color:var(--theme-text-secondary)]">
        <div>{snapshot?.state ?? "connecting"}</div>
        <div>{snapshot?.renderer.renderer ?? "webgl2"} / {snapshot?.renderer.transport ?? "channel"}</div>
        <div>{snapshot?.transport.effectiveEncoding ?? "--"}</div>
        <div>{(snapshot?.transport.effectiveFps ?? 0).toFixed(1)} FPS</div>
      <div>{(snapshot?.transport.decodeMsAvg ?? 0).toFixed(1)} ms</div>
      <div>{(snapshot?.transport.uploadMsAvg ?? 0).toFixed(1)} ms</div>
    </div>
    </div>
  );
}
