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
      "desktopWindowOpened": "{name} opened in a desktop window.",
      "remoteProtocol": "remote",
      "portHintRdp": "Common RDP port: 3389.",
      "portHintVnc": "Common VNC ports: 5900 / 5901.",
      "connectionRefused": "{protocol} connection was refused{endpointPart}. The target service is likely not listening, the port may be wrong, or a firewall is blocking the connection.{hintPart}",
      "connectionTimedOut": "{protocol} connection timed out{endpointPart}. Please check network reachability, security groups/firewall rules, and whether the target service is online.",
      "hostUnreachable": "{protocol} host is unreachable{endpointPart}. Please verify the IP, routing, VPN, and firewall settings.",
      "desktopRuntimeNotReady": "Desktop runtime is not ready.",
      "shellSessionNotReady": "Shell session is not ready.",
      "terminalOnlyDisconnected": "Terminal disconnected. File transfer session is kept.",
      "runtimeConnectedBanner": "[mshellx] Connected",
      "runtimeErrorBanner": "[mshellx] {detail}"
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
      "desktopWindowOpened": "{name} 已在独立桌面窗口中打开。",
      "remoteProtocol": "远程",
      "portHintRdp": "常见 RDP 端口：3389。",
      "portHintVnc": "常见 VNC 端口：5900 / 5901。",
      "connectionRefused": "{protocol} 连接被拒绝{endpointPart}。目标服务很可能没有监听该端口、端口配置错误，或被防火墙拦截。{hintPart}",
      "connectionTimedOut": "{protocol} 连接超时{endpointPart}。请检查网络是否可达、防火墙或安全组规则，以及目标服务是否在线。",
      "hostUnreachable": "{protocol} 目标主机不可达{endpointPart}。请检查 IP、路由、VPN 和防火墙配置。",
      "desktopRuntimeNotReady": "桌面运行时尚未就绪。",
      "shellSessionNotReady": "终端会话尚未就绪。",
      "terminalOnlyDisconnected": "已断开终端，会保留文件传输会话。",
      "runtimeConnectedBanner": "[mshellx] 已连接",
      "runtimeErrorBanner": "[mshellx] {detail}"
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
      "desktopWindowOpened": "{name} 已在獨立桌面視窗中開啟。",
      "remoteProtocol": "遠端",
      "portHintRdp": "常見 RDP 連接埠：3389。",
      "portHintVnc": "常見 VNC 連接埠：5900 / 5901。",
      "connectionRefused": "{protocol} 連線被拒絕{endpointPart}。目標服務很可能沒有監聽該連接埠、連接埠設定錯誤，或遭到防火牆攔截。{hintPart}",
      "connectionTimedOut": "{protocol} 連線逾時{endpointPart}。請檢查網路是否可達、防火牆或安全群組規則，以及目標服務是否在線。",
      "hostUnreachable": "{protocol} 目標主機不可達{endpointPart}。請檢查 IP、路由、VPN 與防火牆設定。",
      "desktopRuntimeNotReady": "桌面執行階段尚未就緒。",
      "shellSessionNotReady": "終端會話尚未就緒。",
      "terminalOnlyDisconnected": "已中斷終端，會保留檔案傳輸會話。",
      "runtimeConnectedBanner": "[mshellx] 已連線",
      "runtimeErrorBanner": "[mshellx] {detail}"
    }
  }
} as const;
