import type { LucideIcon } from "lucide-react";
import {
  Cable,
  LaptopMinimal,
  Monitor,
  Radio,
  Save,
  Server,
  TerminalSquare,
} from "lucide-react";
import { defaultPortByProtocol, isConfigNode } from "@models/connections/connection-tree";
import { supportsCapability } from "@models/connections/connection-capabilities";
import {
  isSshLikeProtocol,
  isUsernameRequiredProtocol,
} from "@models/connections/connection-protocols";
import type {
  ConnectionConfigDraft,
  ConnectionNode,
  ConnectionProtocol,
} from "@models/connections/connection-types";
import {
  createDefaultVncConfig,
  normalizeVncConfig,
} from "@models/connections/vnc-params";
import type { ConnectionEditorLabels, SectionId } from "./shared";

export type SectionItem = {
  id: SectionId;
  label: string;
  icon: LucideIcon;
};

export type ProtocolItem = {
  id: ConnectionProtocol;
  label: string;
  description: string;
  icon: LucideIcon;
};

export const connectionEditorSaveIcon = Save;

const SECTION_ORDER_BY_PROTOCOL: Record<ConnectionProtocol, SectionId[]> = {
  ssh: ["ssh", "proxy", "terminal"],
  mosh: ["mosh", "proxy"],
  telnet: ["telnet", "proxy"],
  rlogin: ["rlogin", "proxy"],
  serial: ["serial"],
  rdp: ["rdp", "proxy"],
  webrtc: ["webrtc", "proxy"],
  vnc: ["vncGeneral", "vncSecurity", "vncViewer", "vncPerformance"],
};

const SECTION_ICON: Record<SectionId, LucideIcon> = {
  ssh: Server,
  mosh: Radio,
  telnet: Server,
  rlogin: Server,
  serial: Cable,
  terminal: TerminalSquare,
  proxy: Server,
  rdp: Monitor,
  webrtc: Monitor,
  vnc: Monitor,
  vncGeneral: Monitor,
  vncSecurity: Monitor,
  vncViewer: Monitor,
  vncPerformance: Monitor,
};

const SECTION_LABEL: Record<SectionId, (labels: ConnectionEditorLabels) => string> = {
  ssh: (labels) => labels.ssh,
  mosh: (labels) => labels.mosh,
  telnet: (labels) => labels.telnet,
  rlogin: (labels) => labels.rlogin,
  serial: (labels) => labels.serial,
  terminal: (labels) => labels.terminal,
  proxy: (labels) => labels.proxy,
  rdp: (labels) => labels.rdp,
  webrtc: (labels) => labels.webrtc,
  vnc: (labels) => labels.vnc,
  vncGeneral: (labels) => labels.general,
  vncSecurity: (labels) => labels.authentication,
  vncViewer: (labels) => labels.viewer,
  vncPerformance: (labels) => labels.performance,
};

export function createDefaultDraft(): ConnectionConfigDraft {
  return {
    name: "",
    protocol: "ssh",
    host: "",
    port: 22,
    remark: "",
    sshAuthMode: "password",
    username: "",
    password: "",
    privateKey: "",
    privateKeyPassphrase: "",
    terminalEncoding: "utf-8",
    terminalType: "xterm-256color",
    startupCommand: "",
    proxyType: "none",
    proxyHost: "",
    proxyPort: 1080,
    proxyUsername: "",
    proxyPassword: "",
    tunnelEnabled: false,
    tunnelHost: "",
    tunnelPort: 22,
    rdpResolution: "1920x1080",
    rdpFullscreen: false,
    rdpMapClipboard: true,
    rdpLocalDrives: false,
    rdpSmartAcceleration: true,
    sshAgentForward: false,
    sshCompression: false,
    sshStrictHostKey: false,
    sshX11Forward: false,
    sshKeepaliveSeconds: 30,
    moshSshPort: 22,
    moshPredictMode: "adaptive",
    moshServerCommand: "",
    moshUdpPortRange: "",
    serialDataBits: 8,
    serialStopBits: "1",
    serialParity: "none",
    serialFlowControl: "none",
    serialLocalEcho: false,
    serialRtsOnConnect: true,
    serialDtrOnConnect: true,
    rdpDomain: "",
    rdpColorDepth: "32",
    rdpAudioMode: "redirect",
    rdpAdminMode: false,
    webrtcDisplayServer: "GNOME (Wayland)",
    webrtcCaptureSource: "PipeWire",
    webrtcVideoCodec: "H264",
    webrtcTransport: "WebSocket",
    webrtcWsPath: "/ws/desktop",
    webrtcAccessToken: "",
    vnc: createDefaultVncConfig(),
  };
}

export function createDraftFromNode(node: ConnectionNode | null): ConnectionConfigDraft {
  if (!isConfigNode(node)) {
    return createDefaultDraft();
  }

  return {
    name: node.name,
    protocol: node.protocol,
    host: node.host,
    port: node.port,
    remark: node.remark,
    sshAuthMode: node.sshAuthMode,
    username: node.username,
    password: node.password,
    privateKey: node.privateKey,
    privateKeyPassphrase: node.privateKeyPassphrase,
    terminalEncoding: node.terminalEncoding,
    terminalType: node.terminalType,
    startupCommand: node.startupCommand,
    proxyType: node.proxyType,
    proxyHost: node.proxyHost,
    proxyPort: node.proxyPort,
    proxyUsername: node.proxyUsername,
    proxyPassword: node.proxyPassword,
    tunnelEnabled: node.tunnelEnabled,
    tunnelHost: node.tunnelHost,
    tunnelPort: node.tunnelPort,
    rdpResolution: node.rdpResolution,
    rdpFullscreen: node.rdpFullscreen,
    rdpMapClipboard: node.rdpMapClipboard,
    rdpLocalDrives: node.rdpLocalDrives,
    rdpSmartAcceleration: node.rdpSmartAcceleration,
    sshAgentForward: node.sshAgentForward,
    sshCompression: node.sshCompression,
    sshStrictHostKey: node.sshStrictHostKey,
    sshX11Forward: node.sshX11Forward,
    sshKeepaliveSeconds: node.sshKeepaliveSeconds,
    moshSshPort: node.moshSshPort,
    moshPredictMode: node.moshPredictMode,
    moshServerCommand: node.moshServerCommand,
    moshUdpPortRange: node.moshUdpPortRange,
    serialDataBits: node.serialDataBits,
    serialStopBits: node.serialStopBits,
    serialParity: node.serialParity,
    serialFlowControl: node.serialFlowControl,
    serialLocalEcho: node.serialLocalEcho,
    serialRtsOnConnect: node.serialRtsOnConnect,
    serialDtrOnConnect: node.serialDtrOnConnect,
    rdpDomain: node.rdpDomain,
    rdpColorDepth: node.rdpColorDepth,
    rdpAudioMode: node.rdpAudioMode,
    rdpAdminMode: node.rdpAdminMode,
    webrtcDisplayServer: node.webrtcDisplayServer,
    webrtcCaptureSource: node.webrtcCaptureSource,
    webrtcVideoCodec: node.webrtcVideoCodec,
    webrtcTransport: node.webrtcTransport,
    webrtcWsPath: node.webrtcWsPath,
    webrtcAccessToken: node.webrtcAccessToken,
    vnc: normalizeVncConfig(node.vnc),
  };
}

export function clampPort(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  if (parsed < 1 || parsed > 65535) return fallback;
  return Math.round(parsed);
}

export function defaultSectionByProtocol(protocol: ConnectionProtocol): SectionId {
  return SECTION_ORDER_BY_PROTOCOL[protocol][0] ?? "ssh";
}

export function createConnectionEditorLabels(isEnglish: boolean): ConnectionEditorLabels {
  return {
    titleCreate: isEnglish ? "Add Connection Config" : "添加连接配置",
    titleEdit: isEnglish ? "Edit Connection Config" : "编辑连接配置",
    protocolFirst: isEnglish ? "Protocol" : "协议",
    protocolHint: isEnglish
      ? "Fields below map directly to the protocol profile stored by the backend."
      : "下方字段会直接映射到后端保存的协议配置。",
    protocolListHint: isEnglish
      ? "Choose a protocol on the left. The right side keeps a fixed height and scrolls independently."
      : "左侧选择协议，右侧区域保持固定高度并独立滚动。",
    protocolSSH: "SSH",
    protocolMOSH: "MOSH",
    protocolTelnet: "Telnet",
    protocolRlogin: "Rlogin",
    protocolSerial: isEnglish ? "Serial" : "串口",
    protocolRDP: isEnglish ? "Windows Remote Desktop" : "Windows 远程桌面",
    protocolWebRTC: "WebRTC",
    protocolVNC: "VNC",
    protocolSSHDesc: isEnglish ? "Secure shell" : "安全终端",
    protocolMOSHDesc: isEnglish ? "Roaming shell" : "漫游终端",
    protocolTelnetDesc: isEnglish ? "Plain terminal" : "明文终端",
    protocolRloginDesc: isEnglish ? "Legacy login" : "传统登录",
    protocolSerialDesc: isEnglish ? "Serial console" : "串口控制台",
    protocolRDPDesc: isEnglish ? "Remote desktop" : "远程桌面",
    protocolWebRTCDesc: isEnglish
      ? "Wayland + PipeWire + H264 desktop stream"
      : "Wayland + PipeWire + H264 桌面流",
    protocolVNCDesc: isEnglish ? "Viewer profile" : "查看器配置",
    general: isEnglish ? "General" : "常规",
    options: isEnglish ? "Options" : "选项",
    expert: isEnglish ? "Expert" : "高级",
    viewer: isEnglish ? "Viewer" : "查看器",
    performance: isEnglish ? "Performance" : "性能",
    common: isEnglish ? "Common" : "通用",
    ssh: "SSH",
    mosh: "MOSH",
    telnet: "Telnet",
    rlogin: "Rlogin",
    serial: isEnglish ? "Serial Console" : "串口控制台",
    terminal: isEnglish ? "Terminal" : "终端",
    proxy: isEnglish ? "Proxy Server" : "代理服务器",
    rdp: isEnglish ? "Windows Desktop" : "Windows 桌面",
    webrtc: "WebRTC",
    vnc: "VNC",
    name: isEnglish ? "Name" : "名称",
    host: isEnglish ? "Host / Device" : "主机 / 设备",
    port: isEnglish ? "Port / Baud" : "端口 / 波特率",
    remark: isEnglish ? "Remark" : "备注",
    authentication: isEnglish ? "Authentication" : "认证",
    authMode: isEnglish ? "Auth Method" : "认证方式",
    authPassword: isEnglish ? "Username & Password" : "用户名 + 密码",
    authPrivateKey: isEnglish ? "Private Key" : "私钥",
    authKeyboardInteractive: isEnglish ? "Keyboard Interactive" : "键盘交互",
    authWindowsPassword: isEnglish ? "Password" : "密码",
    username: isEnglish ? "Username" : "用户名",
    password: isEnglish ? "Password" : "密码",
    privateKey: isEnglish ? "Private Key" : "私钥",
    terminalEncoding: isEnglish ? "Encoding" : "编码",
    terminalType: isEnglish ? "Terminal Type" : "终端类型",
    startupCommand: isEnglish ? "Startup Command" : "启动命令",
    proxyType: isEnglish ? "Proxy Type" : "代理类型",
    proxyHost: isEnglish ? "Proxy Host" : "代理主机",
    proxyPort: isEnglish ? "Proxy Port" : "代理端口",
    proxyUser: isEnglish ? "Proxy Username" : "代理用户名",
    proxyPassword: isEnglish ? "Proxy Password" : "代理密码",
    tunnel: isEnglish ? "Tunnel" : "隧道",
    tunnelEnabled: isEnglish ? "Enable Tunnel" : "启用隧道",
    tunnelHost: isEnglish ? "Tunnel Host" : "隧道主机",
    tunnelPort: isEnglish ? "Tunnel Port" : "隧道端口",
    resolution: isEnglish ? "Resolution" : "分辨率",
    display: isEnglish ? "Display" : "显示",
    fullscreen: isEnglish ? "Fullscreen" : "全屏",
    mapClipboard: isEnglish ? "Map Clipboard" : "映射剪贴板",
    localDrives: isEnglish ? "Local Drives" : "本地驱动器",
    smartAcceleration: isEnglish ? "Smart Acceleration" : "智能加速",
    sshAgentForward: isEnglish ? "Agent Forward" : "转发 Agent",
    sshCompression: isEnglish ? "Compression" : "压缩",
    sshStrictHostKey: isEnglish ? "Strict Host Key" : "严格主机密钥",
    sshX11Forward: isEnglish ? "X11 Forward" : "X11 转发",
    sshKeepaliveSeconds: isEnglish ? "Keepalive" : "保活秒数",
    moshSshPort: isEnglish ? "Bootstrap SSH Port" : "引导 SSH 端口",
    moshPredictMode: isEnglish ? "Prediction" : "预测模式",
    moshServerCommand: isEnglish ? "Server Command" : "服务端命令",
    moshUdpPortRange: isEnglish ? "UDP Port Range" : "UDP 端口范围",
    serialDataBits: isEnglish ? "Data Bits" : "数据位",
    serialStopBits: isEnglish ? "Stop Bits" : "停止位",
    serialParity: isEnglish ? "Parity" : "校验位",
    serialFlowControl: isEnglish ? "Flow Control" : "流控",
    serialLocalEcho: isEnglish ? "Local Echo" : "本地回显",
    serialRtsOnConnect: isEnglish ? "RTS On Connect" : "连接时 RTS",
    serialDtrOnConnect: isEnglish ? "DTR On Connect" : "连接时 DTR",
    rdpDomain: isEnglish ? "Domain" : "域",
    rdpColorDepth: isEnglish ? "Color Depth" : "色深",
    rdpAudioMode: isEnglish ? "Audio Mode" : "音频模式",
    rdpAdminMode: isEnglish ? "Admin Session" : "管理员会话",
    webrtcDisplayServer: isEnglish ? "Display Server" : "显示服务",
    webrtcCaptureSource: isEnglish ? "Capture Source" : "采集源",
    webrtcVideoCodec: isEnglish ? "Video Codec" : "视频编码",
    webrtcTransport: isEnglish ? "Transport" : "传输方式",
    webrtcWsPath: isEnglish ? "WebSocket Path" : "WebSocket 路径",
    webrtcAccessToken: isEnglish ? "Access Token" : "访问令牌",
    cancel: isEnglish ? "Cancel" : "取消",
    save: isEnglish ? "Save" : "保存",
    required: isEnglish ? "Please fill in required fields." : "请填写必填项。",
    sectionHintSSH: isEnglish
      ? "Configure SSH host, auth and terminal encoding."
      : "配置 SSH 主机、认证和终端编码。",
    sectionHintMOSH: isEnglish
      ? "Configure Mosh SSH bootstrap auth and prediction behavior."
      : "配置 Mosh 的 SSH 引导认证和预测行为。",
    sectionHintTelnet: isEnglish
      ? "Configure Telnet endpoint, credentials and encoding."
      : "配置 Telnet 地址、账号和编码。",
    sectionHintRlogin: isEnglish
      ? "Configure Rlogin endpoint, credentials and encoding."
      : "配置 Rlogin 地址、账号和编码。",
    sectionHintSerial: isEnglish
      ? "Configure serial device path, baud rate and line discipline."
      : "配置串口设备路径、波特率和线路参数。",
    sectionHintTerminal: isEnglish
      ? "Configure terminal encoding used by the shell session."
      : "配置 shell 会话使用的终端编码。",
    sectionHintRDP: isEnglish
      ? "Configure RDP account, resolution and desktop capabilities."
      : "配置 RDP 账号、分辨率和桌面能力。",
    sectionHintWebRTC: isEnglish
      ? "Configure the Wayland + PipeWire + H264 + WebSocket desktop stream pipeline."
      : "配置 Wayland + PipeWire + H264 + WebSocket 桌面流链路。",
    sectionHintVNC: isEnglish
      ? "Configure VNC authentication and viewer preferences."
      : "配置 VNC 认证和查看器偏好。",
  };
}

export function createProtocolItems(labels: ConnectionEditorLabels): ProtocolItem[] {
  return [
    {
      id: "ssh",
      label: labels.protocolSSH,
      description: labels.protocolSSHDesc,
      icon: LaptopMinimal,
    },
    {
      id: "mosh",
      label: labels.protocolMOSH,
      description: labels.protocolMOSHDesc,
      icon: Radio,
    },
    {
      id: "telnet",
      label: labels.protocolTelnet,
      description: labels.protocolTelnetDesc,
      icon: Server,
    },
    {
      id: "rlogin",
      label: labels.protocolRlogin,
      description: labels.protocolRloginDesc,
      icon: Server,
    },
    {
      id: "serial",
      label: labels.protocolSerial,
      description: labels.protocolSerialDesc,
      icon: Cable,
    },
    {
      id: "rdp",
      label: labels.protocolRDP,
      description: labels.protocolRDPDesc,
      icon: Monitor,
    },
    {
      id: "webrtc",
      label: labels.protocolWebRTC,
      description: labels.protocolWebRTCDesc,
      icon: Monitor,
    },
    {
      id: "vnc",
      label: labels.protocolVNC,
      description: labels.protocolVNCDesc,
      icon: Server,
    },
  ];
}

export function createSectionItems(
  protocol: ConnectionProtocol,
  labels: ConnectionEditorLabels,
): SectionItem[] {
  return SECTION_ORDER_BY_PROTOCOL[protocol].map((id) => ({
    id,
    label: SECTION_LABEL[id](labels),
    icon: SECTION_ICON[id],
  }));
}

export function resolveSectionHint(
  section: SectionId,
  labels: ConnectionEditorLabels,
): string {
  const map: Record<SectionId, string> = {
    ssh: labels.sectionHintSSH,
    mosh: labels.sectionHintMOSH,
    telnet: labels.sectionHintTelnet,
    rlogin: labels.sectionHintRlogin,
    serial: labels.sectionHintSerial,
    terminal: labels.sectionHintTerminal,
    proxy: labels.sectionHintSSH,
    rdp: labels.sectionHintRDP,
    webrtc: labels.sectionHintWebRTC,
    vnc: labels.sectionHintVNC,
    vncGeneral: labels.sectionHintVNC,
    vncSecurity: labels.sectionHintVNC,
    vncViewer: labels.sectionHintVNC,
    vncPerformance: labels.sectionHintVNC,
  };
  return map[section];
}

export function normalizeSubmitDraft(
  draft: ConnectionConfigDraft,
  labels: ConnectionEditorLabels,
): ConnectionConfigDraft | null {
  const name = draft.name.trim();
  const host = draft.host.trim();
  const usernameRequired = isUsernameRequiredProtocol(draft.protocol);
  const sshLikeProtocol = isSshLikeProtocol(draft.protocol);
  const terminalProtocol = supportsCapability(draft.protocol, "terminal");
  const supportsStartupCommand = terminalProtocol && draft.protocol !== "serial";
  const supportsSshPrivateKey =
    sshLikeProtocol &&
    (draft.protocol === "ssh" || draft.protocol === "mosh");
  const supportsSshKeyboardInteractive = draft.protocol === "ssh";

  if (!name || !host) {
    return null;
  }

  if (usernameRequired && !draft.username.trim()) {
    return null;
  }

  if (draft.protocol === "webrtc" && !draft.webrtcAccessToken.trim()) {
    return null;
  }

  void labels;
  return {
    ...draft,
    name,
    host,
    port: clampPort(draft.port, defaultPortByProtocol(draft.protocol)),
    remark: draft.remark.trim(),
    sshAuthMode: supportsSshKeyboardInteractive
      ? (draft.sshAuthMode === "privateKey" || draft.sshAuthMode === "keyboardInteractive"
          ? draft.sshAuthMode
          : "password")
      : supportsSshPrivateKey && draft.sshAuthMode === "privateKey"
        ? "privateKey"
        : "password",
    username:
      draft.protocol === "serial" || draft.protocol === "webrtc"
        ? ""
        : draft.username.trim(),
    password:
      supportsSshPrivateKey && draft.sshAuthMode === "privateKey"
        ? ""
        : draft.protocol === "webrtc"
          ? ""
          : draft.password,
    privateKey: supportsSshPrivateKey && draft.sshAuthMode === "privateKey"
      ? draft.privateKey
      : "",
    privateKeyPassphrase:
      supportsSshPrivateKey && draft.sshAuthMode === "privateKey"
        ? draft.privateKeyPassphrase
        : "",
    terminalEncoding: terminalProtocol ? draft.terminalEncoding.trim() || "utf-8" : "utf-8",
    terminalType: terminalProtocol ? draft.terminalType.trim() || "xterm-256color" : "xterm-256color",
    startupCommand: supportsStartupCommand ? draft.startupCommand.trim() : "",
    proxyType: supportsCapability(draft.protocol, "proxy") ? draft.proxyType : "none",
    proxyHost:
      supportsCapability(draft.protocol, "proxy") && draft.proxyType !== "none"
        ? draft.proxyHost.trim()
        : "",
    proxyPort:
      supportsCapability(draft.protocol, "proxy") && draft.proxyType !== "none"
        ? clampPort(draft.proxyPort, 1080)
        : 1080,
    proxyUsername:
      supportsCapability(draft.protocol, "proxy") && draft.proxyType !== "none"
        ? draft.proxyUsername.trim()
        : "",
    proxyPassword:
      supportsCapability(draft.protocol, "proxy") && draft.proxyType !== "none"
        ? draft.proxyPassword
        : "",
    tunnelEnabled: false,
    tunnelHost: "",
    tunnelPort: 22,
    rdpResolution:
      draft.protocol === "rdp"
        ? draft.rdpResolution.trim() || "1920x1080"
        : "1920x1080",
    rdpFullscreen: draft.protocol === "rdp" ? draft.rdpFullscreen : false,
    rdpMapClipboard: draft.protocol === "rdp" ? draft.rdpMapClipboard : true,
    rdpLocalDrives: draft.protocol === "rdp" ? draft.rdpLocalDrives : false,
    rdpSmartAcceleration:
      draft.protocol === "rdp" ? draft.rdpSmartAcceleration : true,
    sshAgentForward:
      draft.protocol === "ssh" || draft.protocol === "mosh"
        ? draft.sshAgentForward
        : false,
    sshCompression:
      draft.protocol === "ssh" || draft.protocol === "mosh"
        ? draft.sshCompression
        : false,
    sshStrictHostKey:
      supportsCapability(draft.protocol, "strictRemoteIdentity")
        ? draft.sshStrictHostKey
        : false,
    sshX11Forward: draft.protocol === "ssh" ? draft.sshX11Forward : false,
    sshKeepaliveSeconds:
      supportsCapability(draft.protocol, "keepalive")
        ? Math.max(0, Math.min(3600, Math.round(Number(draft.sshKeepaliveSeconds) || 30)))
        : 0,
    moshSshPort:
      draft.protocol === "mosh" ? clampPort(draft.moshSshPort, 22) : 22,
    moshPredictMode:
      draft.protocol === "mosh" ? draft.moshPredictMode : "adaptive",
    moshServerCommand:
      draft.protocol === "mosh" ? draft.moshServerCommand.trim() : "",
    moshUdpPortRange:
      draft.protocol === "mosh" ? draft.moshUdpPortRange.trim() : "",
    serialDataBits: draft.protocol === "serial" ? draft.serialDataBits : 8,
    serialStopBits: draft.protocol === "serial" ? draft.serialStopBits : "1",
    serialParity: draft.protocol === "serial" ? draft.serialParity : "none",
    serialFlowControl:
      draft.protocol === "serial" ? draft.serialFlowControl : "none",
    serialLocalEcho: draft.protocol === "serial" ? draft.serialLocalEcho : false,
    serialRtsOnConnect:
      draft.protocol === "serial" ? draft.serialRtsOnConnect : true,
    serialDtrOnConnect:
      draft.protocol === "serial" ? draft.serialDtrOnConnect : true,
    rdpDomain: draft.protocol === "rdp" ? draft.rdpDomain.trim() : "",
    rdpColorDepth: draft.protocol === "rdp" ? draft.rdpColorDepth : "32",
    rdpAudioMode: draft.protocol === "rdp" ? draft.rdpAudioMode : "redirect",
    rdpAdminMode: draft.protocol === "rdp" ? draft.rdpAdminMode : false,
    webrtcDisplayServer:
      draft.protocol === "webrtc"
        ? draft.webrtcDisplayServer.trim() || "GNOME (Wayland)"
        : "GNOME (Wayland)",
    webrtcCaptureSource:
      draft.protocol === "webrtc"
        ? draft.webrtcCaptureSource.trim() || "PipeWire"
        : "PipeWire",
    webrtcVideoCodec:
      draft.protocol === "webrtc"
        ? draft.webrtcVideoCodec.trim() || "H264"
        : "H264",
    webrtcTransport:
      draft.protocol === "webrtc"
        ? draft.webrtcTransport.trim() || "WebSocket"
        : "WebSocket",
    webrtcWsPath:
      draft.protocol === "webrtc"
        ? draft.webrtcWsPath.trim() || "/ws/desktop"
        : "/ws/desktop",
    webrtcAccessToken:
      draft.protocol === "webrtc"
        ? draft.webrtcAccessToken
        : "",
    vnc:
      draft.protocol === "vnc"
        ? normalizeVncConfig(draft.vnc)
        : createDefaultVncConfig(),
  };
}
