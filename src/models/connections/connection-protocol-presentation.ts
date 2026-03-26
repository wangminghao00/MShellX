import type {
  ConnectionConfigDraft,
  ConnectionConfigNode,
  ConnectionProtocol,
  SshAuthMode,
} from "@models/connections/connection-types";
import { getProtocolMeta, isSshLikeProtocol } from "@models/connections/connection-protocols";

export function getSupportedAuthModes(protocol: ConnectionProtocol): SshAuthMode[] {
  if (!isSshLikeProtocol(protocol)) {
    return ["password"];
  }
  if (protocol === "mosh") {
    return ["password", "privateKey"];
  }
  return ["password", "privateKey", "keyboardInteractive"];
}

export function normalizeAuthMode(protocol: ConnectionProtocol, mode: SshAuthMode): SshAuthMode {
  const supportedModes = getSupportedAuthModes(protocol);
  return supportedModes.includes(mode) ? mode : supportedModes[0];
}

export function getProtocolCapabilityTags(protocol: ConnectionProtocol, isEnglish: boolean): string[] {
  const meta = getProtocolMeta(protocol);
  const tags: string[] = [];

  if (meta.family === "ssh") {
    tags.push(isEnglish ? "Terminal" : "终端");
    tags.push(isEnglish ? "Tunnel" : "隧道");
  }
  if (meta.family === "rdp") {
    tags.push(isEnglish ? "Desktop" : "桌面");
    tags.push(isEnglish ? "Display" : "显示");
  }
  if (meta.family === "vnc") {
    tags.push(isEnglish ? "Desktop" : "桌面");
  }
  if (meta.family === "webrtc") {
    tags.push(isEnglish ? "Desktop" : "桌面");
    tags.push("Wayland");
    tags.push("PipeWire");
  }
  if (meta.family === "telnet") {
    tags.push(isEnglish ? "Terminal" : "终端");
  }
  if (meta.family === "rlogin") {
    tags.push(isEnglish ? "Terminal" : "终端");
  }
  if (meta.family === "serial") {
    tags.push(isEnglish ? "Serial" : "串口");
    tags.push(isEnglish ? "Console" : "控制台");
  }

  tags.push(isEnglish ? "Proxy" : "代理");
  return tags;
}

export function getAuthModeLabel(protocol: ConnectionProtocol, authMode: SshAuthMode, isEnglish: boolean): string {
  if (protocol === "serial") {
    return isEnglish ? "Direct Session" : "直连会话";
  }
  if (!isSshLikeProtocol(protocol)) {
    if (protocol === "vnc") {
      return isEnglish ? "Password" : "密码";
    }
    if (protocol === "webrtc") {
      return isEnglish ? "Access Token" : "访问令牌";
    }
    if (protocol === "telnet" || protocol === "rlogin") {
      return isEnglish ? "Username + Password" : "用户名 + 密码";
    }
    return isEnglish ? "Username + Password" : "用户名 + 密码";
  }
  if (authMode === "privateKey") {
    return isEnglish ? "Private Key" : "私钥";
  }
  if (authMode === "keyboardInteractive") {
    return isEnglish ? "Keyboard Interactive" : "键盘交互";
  }
  return isEnglish ? "Password" : "密码";
}

export function resolveDraftAuthMode(draft: Pick<ConnectionConfigDraft, "protocol" | "sshAuthMode">): SshAuthMode {
  return normalizeAuthMode(draft.protocol, draft.sshAuthMode);
}

export function resolveNodeAuthMode(node: ConnectionConfigNode): SshAuthMode {
  if (!isSshLikeProtocol(node.protocol)) {
    return "password";
  }
  return normalizeAuthMode(node.protocol, node.sshAuthMode);
}

export function isRuntimeConnectableProtocol(protocol: ConnectionProtocol): boolean {
  return (
    protocol === "ssh" ||
    protocol === "mosh" ||
    protocol === "telnet" ||
    protocol === "rlogin" ||
    protocol === "serial" ||
    protocol === "rdp" ||
    protocol === "vnc" ||
    protocol === "webrtc"
  );
}

export function getProtocolEndpointSummary(node: ConnectionConfigNode, isEnglish: boolean): string {
  if (node.protocol === "rdp") {
    return `${node.host}:${node.port} ? ${node.rdpResolution || "1920x1080"}`;
  }
  if (node.protocol === "vnc") {
    return `${node.host}:${node.port} ? ${isEnglish ? "Viewer" : "查看器"}`;
  }
  if (node.protocol === "webrtc") {
    return `${node.host}:${node.port}${node.webrtcWsPath || "/ws/desktop"} · ${node.webrtcVideoCodec || "H264"} / ${node.webrtcTransport || "WebSocket"}`;
  }
  if (node.protocol === "mosh") {
    return `${node.host}:${node.port} · ${isEnglish ? "Roaming shell" : "漫游终端"}`;
  }
  if (node.protocol === "telnet") {
    return `${node.host}:${node.port} · ${isEnglish ? "Plain terminal" : "纯文本终端"}`;
  }
  if (node.protocol === "rlogin") {
    return `${node.host}:${node.port} · ${isEnglish ? "Legacy login" : "传统登录"}`;
  }
  if (node.protocol === "serial") {
    return `${node.host}${node.port ? ` · ${node.port} baud` : ""}`;
  }
  return `${node.host}:${node.port}`;
}
