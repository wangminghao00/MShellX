"use client";

import { Camera, Expand, Pause, Play, RefreshCcw, RotateCcw, Video } from "lucide-react";
import type { DesktopPerformanceProfile } from "@services/api/desktop-sessions";
import { Button } from "@components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { PROFILE_OPTIONS } from "./workspace-desktop-view-helpers";

type WorkspaceDesktopViewToolbarProps = {
  profile: DesktopPerformanceProfile;
  t: (key: string) => string;
  text: {
    refresh: string;
    full: string;
    reconnect: string;
    disconnect: string;
    pause: string;
    resume: string;
    fullscreen: string;
    screenshot: string;
    record: string;
    stop: string;
  };
  displayPaused: boolean;
  isRecording: boolean;
  lowPerfMode: boolean;
  snapshotState?: string | null;
  rendererText: string;
  encodingText: string;
  fpsText: string;
  decodeText: string;
  uploadText: string;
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
  t,
  text,
  displayPaused,
  isRecording,
  lowPerfMode,
  snapshotState,
  rendererText,
  encodingText,
  fpsText,
  decodeText,
  uploadText,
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
        <Select value={profile} onValueChange={onProfileChange}>
          <SelectTrigger className="h-9 w-48 rounded-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PROFILE_OPTIONS.map(([value, key]) => (
              <SelectItem key={value} value={value}>
                {t(key)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onRefresh}>
          <RefreshCcw className="mr-2 h-4 w-4" />
          {text.refresh}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onFullRefresh}>
          <RotateCcw className="mr-2 h-4 w-4" />
          {text.full}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onTogglePause}>
          {displayPaused ? <Play className="mr-2 h-4 w-4" /> : <Pause className="mr-2 h-4 w-4" />}
          {displayPaused ? text.resume : text.pause}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onToggleFullscreen}>
          <Expand className="mr-2 h-4 w-4" />
          {text.fullscreen}
        </Button>
        <Button size="sm" variant="outline" className="rounded-full" onClick={onReconnect}>
          {text.reconnect}
        </Button>
        <Button size="sm" variant="outline" className="rounded-full" onClick={onDisconnect}>
          {text.disconnect}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onScreenshot}>
          <Camera className="mr-2 h-4 w-4" />
          {text.screenshot}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onToggleRecording}>
          <Video className="mr-2 h-4 w-4" />
          {isRecording ? text.stop : text.record}
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-[color:var(--theme-text-secondary)]">
        <div>{snapshotState ?? "connecting"}</div>
        <div>{rendererText}</div>
        <div>{encodingText}</div>
        <div>{fpsText}</div>
        <div>{decodeText}</div>
        <div>{uploadText}</div>
        {lowPerfMode ? <div>low-perf</div> : null}
      </div>
    </div>
  );
}
