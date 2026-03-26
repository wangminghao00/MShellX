import type { ConnectionProtocol } from "@models/connections/connection-types";

type ConnectionErrorContext = {
  isEnglish: boolean;
  protocol?: ConnectionProtocol;
  host?: string;
  port?: number;
};

function protocolLabel(
  protocol: ConnectionProtocol | undefined,
  isEnglish: boolean,
) {
  if (protocol === "rdp") {
    return "RDP";
  }
  if (protocol === "vnc") {
    return "VNC";
  }
  if (protocol === "webrtc") {
    return "WebRTC";
  }
  if (protocol === "ssh") {
    return "SSH";
  }
  if (protocol === "mosh") {
    return "MOSH";
  }
  return isEnglish ? "remote" : "远程";
}

function endpointLabel(host?: string, port?: number) {
  if (!host || !port) {
    return "";
  }
  return `${host}:${port}`;
}

function portHint(
  protocol: ConnectionProtocol | undefined,
  isEnglish: boolean,
) {
  if (protocol === "rdp") {
    return isEnglish ? "Common RDP port: 3389." : "常见 RDP 端口：3389。";
  }
  if (protocol === "vnc") {
    return isEnglish ? "Common VNC ports: 5900 / 5901." : "常见 VNC 端口：5900 / 5901。";
  }
  if (protocol === "webrtc") {
    return isEnglish
      ? "Common WebSocket service ports: 8080 / 8443."
      : "常见 WebSocket 服务端口：8080 / 8443。";
  }
  return "";
}

export function humanizeConnectionError(
  message: string,
  context: ConnectionErrorContext,
) {
  const lowered = message.toLowerCase();
  const protocol = protocolLabel(context.protocol, context.isEnglish);
  const endpoint = endpointLabel(context.host, context.port);
  const hint = portHint(context.protocol, context.isEnglish);

  if (
    lowered.includes("os error 10061") ||
    lowered.includes("actively refused") ||
    message.includes("积极拒绝") ||
    lowered.includes("connection refused")
  ) {
    return context.isEnglish
      ? `${protocol} connection was refused${endpoint ? `: ${endpoint}` : ""}. The target service is likely not listening, the port may be wrong, or a firewall is blocking the connection. ${hint}`.trim()
      : `${protocol} 连接被拒绝${endpoint ? `：${endpoint}` : ""}。目标服务很可能没有监听该端口、端口配置错误，或被防火墙拦截。${hint}`.trim();
  }

  if (lowered.includes("timed out")) {
    return context.isEnglish
      ? `${protocol} connection timed out${endpoint ? `: ${endpoint}` : ""}. Please check network reachability, security groups/firewall rules, and whether the target service is online.`
      : `${protocol} 连接超时${endpoint ? `：${endpoint}` : ""}。请检查网络是否可达、防火墙或安全组规则，以及目标服务是否在线。`;
  }

  if (
    lowered.includes("host unreachable") ||
    lowered.includes("network unreachable") ||
    lowered.includes("no route to host")
  ) {
    return context.isEnglish
      ? `${protocol} host is unreachable${endpoint ? `: ${endpoint}` : ""}. Please verify the IP, routing, VPN, and firewall settings.`
      : `${protocol} 目标主机不可达${endpoint ? `：${endpoint}` : ""}。请检查 IP、路由、VPN 和防火墙配置。`;
  }

  return message;
}
