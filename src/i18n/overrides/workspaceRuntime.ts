export const workspaceRuntimeLocaleOverrides = {
  "en-US": {
    "workspaceRuntime": {
      "desktopWorkerDegraded": "Desktop runtime is degraded under viewer backpressure.",
      "desktopDisconnected": "Desktop session disconnected.",
      "desktopErrored": "Desktop session reported an error.",
      "desktopSnapshotUnavailable": "Desktop session snapshot unavailable.",
      "startupVncLaunchFailed": "Failed to launch startup VNC viewer request.",
      "autoReconnectFailed": "Auto reconnect failed"
    }
  },
  "zh-CN": {
    "workspaceRuntime": {
      "desktopWorkerDegraded": "桌面工作线程因查看器背压进入降级状态。",
      "desktopDisconnected": "桌面会话已断开。",
      "desktopErrored": "桌面会话报告了错误。",
      "desktopSnapshotUnavailable": "桌面会话快照不可用。",
      "startupVncLaunchFailed": "启动 VNC 查看器命令行请求失败。",
      "autoReconnectFailed": "自动重连失败"
    }
  },
  "zh-TW": {
    "workspaceRuntime": {
      "desktopWorkerDegraded": "桌面工作執行緒因查看器背壓進入降級狀態。",
      "desktopDisconnected": "桌面會話已中斷。",
      "desktopErrored": "桌面會話回報了錯誤。",
      "desktopSnapshotUnavailable": "桌面會話快照不可用。",
      "startupVncLaunchFailed": "啟動 VNC 查看器命令列請求失敗。",
      "autoReconnectFailed": "自動重連失敗"
    }
  }
} as const;
