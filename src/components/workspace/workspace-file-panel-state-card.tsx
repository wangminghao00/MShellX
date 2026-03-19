"use client";

import { Button } from "@components/ui/button";

type WorkspaceFilePanelStateCardProps = {
  isEnglish: boolean;
  mode: "empty-session" | "load-error";
  message?: string;
  onPrimaryAction?: () => void;
  onSecondaryAction?: () => void;
  onTertiaryAction?: () => void;
};

export function WorkspaceFilePanelStateCard({
  isEnglish,
  mode,
  message,
  onPrimaryAction,
  onSecondaryAction,
  onTertiaryAction,
}: WorkspaceFilePanelStateCardProps) {
  if (mode === "empty-session") {
    return (
      <div className="flex h-full items-center justify-center px-4 py-4">
        <div className="app-surface-card flex max-w-md flex-col gap-3 rounded-[18px] px-5 py-5 text-center">
          <div className="text-sm font-medium text-[var(--theme-text-primary)]">
            {isEnglish ? "No active session for file operations" : "当前没有可用的文件会话"}
          </div>
          <div className="text-xs text-[var(--theme-text-secondary)]">
            {isEnglish ? "Open an SSH-capable session to use remote file operations." : "请先打开支持 SSH 文件传输的会话后再使用远程文件操作。"}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onPrimaryAction ? (
              <Button type="button" size="sm" className="h-8 rounded-full px-3" onClick={onPrimaryAction}>
                {isEnglish ? "Reconnect" : "重新连接"}
              </Button>
            ) : null}
            {onSecondaryAction ? (
              <Button type="button" size="sm" variant="secondary" className="h-8 rounded-full px-3" onClick={onSecondaryAction}>
                {isEnglish ? "Open Connections" : "打开连接管理"}
              </Button>
            ) : null}
            {onTertiaryAction ? (
              <Button type="button" size="sm" variant="ghost" className="h-8 rounded-full px-3" onClick={onTertiaryAction}>
                {isEnglish ? "New Connection" : "新建连接"}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center px-4 py-4">
      <div className="flex max-w-md flex-col gap-3 rounded-[18px] border border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_12%,var(--theme-bg-secondary)_88%)] px-5 py-5 text-center shadow-[var(--app-panel-shadow)] backdrop-blur-xl">
        <div className="text-sm font-medium text-[color:var(--theme-error)]">
          {isEnglish ? "File panel failed to load" : "文件面板加载失败"}
        </div>
        <div className="text-xs text-[color:color-mix(in_srgb,var(--theme-error)_82%,var(--theme-text-secondary)_18%)]">
          {message || (isEnglish ? "Failed to load remote files." : "加载远程文件失败。")}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onPrimaryAction ? (
            <Button type="button" size="sm" className="h-8 rounded-full px-3" onClick={onPrimaryAction}>
              {isEnglish ? "Retry" : "重试"}
            </Button>
          ) : null}
          {onSecondaryAction ? (
            <Button type="button" size="sm" variant="secondary" className="h-8 rounded-full px-3" onClick={onSecondaryAction}>
              {isEnglish ? "Reconnect Session" : "重连会话"}
            </Button>
          ) : null}
          {onTertiaryAction ? (
            <Button type="button" size="sm" variant="ghost" className="h-8 rounded-full px-3" onClick={onTertiaryAction}>
              {isEnglish ? "Open Connections" : "打开连接管理"}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
