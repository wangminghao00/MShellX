export const workspaceTerminalsLocaleOverrides = {
  "en-US": {
    "workspaceTerminals": {
      "newConnection": "New Connection",
      "unsupportedWorkspaceProtocol": "This protocol is not implemented in workspace runtime.",
      "trustHostKeyTitle": "Trust SSH Host Key",
      "trustHostKeyMessage": "SSH host key for {host}:{port} is not trusted yet.\n\nType: {keyType}\nFingerprint: {fingerprint}\n\nTrust this fingerprint and retry the connection?",
      "trustAndRetry": "Trust & Retry",
      "trustCanceled": "SSH connection was canceled because the host key is not trusted.",
      "trustedReconnect": "SSH host key trusted. Reconnecting...",
      "terminalConnectFailed": "Terminal connect failed",
      "desktopRuntimeNotReady": "Desktop runtime is not ready.",
      "shellSessionNotReady": "Shell session is not ready."
    }
  },
  "zh-CN": {
    "workspaceTerminals": {
      "newConnection": "新建连接",
      "unsupportedWorkspaceProtocol": "当前协议暂未接入工作区运行时。",
      "trustHostKeyTitle": "信任 SSH 主机密钥",
      "trustHostKeyMessage": "SSH 主机 {host}:{port} 的主机密钥尚未受信任。\n\n类型: {keyType}\n指纹: {fingerprint}\n\n要信任该指纹并重新连接吗？",
      "trustAndRetry": "信任并重试",
      "trustCanceled": "SSH 连接已取消，因为该主机密钥尚未被信任。",
      "trustedReconnect": "SSH 主机密钥已信任，正在重新连接。",
      "terminalConnectFailed": "终端连接失败",
      "desktopRuntimeNotReady": "桌面运行时尚未就绪。",
      "shellSessionNotReady": "终端会话尚未就绪。"
    }
  },
  "zh-TW": {
    "workspaceTerminals": {
      "newConnection": "新增連線",
      "unsupportedWorkspaceProtocol": "目前協議尚未接入工作空間執行階段。",
      "trustHostKeyTitle": "信任 SSH 主機金鑰",
      "trustHostKeyMessage": "SSH 主機 {host}:{port} 的主機金鑰尚未受信任。\n\n類型: {keyType}\n指紋: {fingerprint}\n\n要信任此指紋並重新連線嗎？",
      "trustAndRetry": "信任並重試",
      "trustCanceled": "SSH 連線已取消，因為該主機金鑰尚未受信任。",
      "trustedReconnect": "SSH 主機金鑰已受信任，正在重新連線。",
      "terminalConnectFailed": "終端連線失敗",
      "desktopRuntimeNotReady": "桌面執行階段尚未就緒。",
      "shellSessionNotReady": "終端會話尚未就緒。"
    }
  }
} as const;
