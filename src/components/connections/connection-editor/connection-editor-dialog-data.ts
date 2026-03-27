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
import type { ConnectionProfile } from "@models/connections/connection-profile";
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
    rdp: {
      securityMode: "autoSecure",
      legacyRdpSecurityEnabled: false,
      tlsValidation: "systemOrTrustStore",
      resolution: "1920x1080",
      fullscreen: false,
      dynamicResize: true,
      mapClipboard: true,
      localDrives: false,
      printerRedirect: false,
      smartAcceleration: true,
      targetFps: 30,
      domain: "",
      backupTargets: "",
      colorDepth: "32",
      audioMode: "redirect",
      adminMode: false,
      autoReconnect: true,
      connectTimeoutMs: 8000,
      healthCheckMs: 5000,
    },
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
    rdp: {
      resolution: node.rdpResolution,
      fullscreen: node.rdpFullscreen,
      dynamicResize: true,
      mapClipboard: node.rdpMapClipboard,
      localDrives: node.rdpLocalDrives,
      printerRedirect: false,
      smartAcceleration: node.rdpSmartAcceleration,
      targetFps: 30,
      domain: node.rdpDomain,
      backupTargets: "",
      colorDepth: node.rdpColorDepth,
      audioMode: node.rdpAudioMode,
      adminMode: node.rdpAdminMode,
      securityMode: "autoSecure",
      legacyRdpSecurityEnabled: false,
      tlsValidation: node.sshStrictHostKey
        ? "systemOrTrustStore"
        : "insecureNoValidation",
      autoReconnect: true,
      connectTimeoutMs: 8000,
      healthCheckMs: 5000,
    },
    vnc: normalizeVncConfig(node.vnc),
  };
}

export function createDraftFromProfile(profile: ConnectionProfile): ConnectionConfigDraft {
  const base = createDefaultDraft();
  const draft: ConnectionConfigDraft = {
    ...base,
    name: profile.name,
    protocol: profile.protocol,
    host: profile.common.endpoint.host,
    port: profile.common.endpoint.port,
    remark: profile.common.remark,
    sshAuthMode: profile.auth.authMode,
    username:
      profile.protocol === "vnc"
        ? ""
        : profile.common.endpoint.username,
    terminalEncoding: profile.terminal.terminalEncoding,
    terminalType: profile.terminal.terminalType,
    startupCommand: profile.terminal.startupCommand,
    proxyType: profile.transport.proxyType,
    proxyHost: profile.transport.proxyHost,
    proxyPort: profile.transport.proxyPort,
    proxyUsername: profile.transport.proxyUsername,
    sshStrictHostKey: profile.security.strictRemoteIdentity,
    sshKeepaliveSeconds: profile.transport.keepaliveSeconds,
    vnc: profile.protocol === "vnc" ? normalizeVncConfig(profile.vnc) : createDefaultVncConfig(),
    rdp: profile.rdp
      ? {
          securityMode: profile.rdp.security.securityMode,
          legacyRdpSecurityEnabled:
            profile.rdp.security.legacyRdpSecurityEnabled,
          tlsValidation: profile.rdp.security.tlsValidation,
          resolution: profile.rdp.display.resolution,
          fullscreen: profile.rdp.display.fullscreen,
          dynamicResize: profile.rdp.display.dynamicResize,
          mapClipboard: profile.rdp.channels.clipboard,
          localDrives: profile.rdp.channels.driveRedirect,
          printerRedirect: profile.rdp.channels.printerRedirect,
          smartAcceleration: profile.rdp.graphics.smartAcceleration,
          targetFps: profile.rdp.graphics.targetFps,
          domain: profile.rdp.endpoint.domain,
          backupTargets: profile.rdp.endpoint.backupTargets,
          colorDepth: profile.rdp.display.colorDepth,
          audioMode:
            profile.rdp.channels.audioOut === "remotePlayback"
              ? "local"
              : profile.rdp.channels.audioOut === "mute"
                ? "mute"
                : "redirect",
          adminMode: profile.rdp.endpoint.adminMode,
          autoReconnect: profile.rdp.highAvailability.autoReconnect,
          connectTimeoutMs: profile.rdp.highAvailability.connectTimeoutMs,
          healthCheckMs: profile.rdp.highAvailability.healthCheckMs,
        }
      : base.rdp,
  };

  switch (profile.extension?.protocol) {
    case "ssh":
      draft.sshAgentForward = profile.extension.agentForward;
      draft.sshCompression = profile.extension.compression;
      draft.sshX11Forward = profile.extension.x11Forward;
      break;
    case "mosh":
      draft.moshSshPort = profile.extension.sshPort;
      draft.moshPredictMode = profile.extension.predictMode;
      draft.moshServerCommand = profile.extension.serverCommand;
      draft.moshUdpPortRange = profile.extension.udpPortRange;
      break;
    case "serial":
      draft.serialDataBits = profile.extension.dataBits;
      draft.serialStopBits = profile.extension.stopBits;
      draft.serialParity = profile.extension.parity;
      draft.serialFlowControl = profile.extension.flowControl;
      draft.serialLocalEcho = profile.extension.localEcho;
      draft.serialRtsOnConnect = profile.extension.rtsOnConnect;
      draft.serialDtrOnConnect = profile.extension.dtrOnConnect;
      break;
    default:
      break;
  }

  return draft;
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
    reset: isEnglish ? "Reset" : "重置",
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
    protocolRDP: "RDP",
    protocolVNC: "VNC",
    protocolSSHDesc: isEnglish ? "Secure shell" : "安全终端",
    protocolMOSHDesc: isEnglish ? "Roaming shell" : "漫游终端",
    protocolTelnetDesc: isEnglish ? "Plain terminal" : "明文终端",
    protocolRloginDesc: isEnglish ? "Legacy login" : "传统登录",
    protocolSerialDesc: isEnglish ? "Serial console" : "串口控制台",
    protocolRDPDesc: isEnglish ? "Remote desktop" : "远程桌面",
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
    rdp: "RDP",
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
    rdpBackupTargets: isEnglish ? "Backup Targets" : "备份目标",
    rdpConnectTimeoutMs: isEnglish ? "Connect Timeout" : "连接超时",
    rdpDynamicResize: isEnglish ? "Dynamic Resize" : "动态分辨率",
    rdpHealthCheckMs: isEnglish ? "Health Check" : "健康检查",
    rdpLegacySecurity: isEnglish ? "Legacy RDP Security" : "旧版 RDP 安全",
    rdpPrinterRedirect: isEnglish ? "Printer Redirect" : "打印机重定向",
    rdpTargetFps: isEnglish ? "Target FPS" : "目标 FPS",
    rdpTlsValidation: isEnglish ? "TLS Validation" : "TLS 校验",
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
    sectionHintVNC: isEnglish
      ? "Configure VNC authentication and viewer preferences."
      : "配置 VNC 认证和查看器偏好。",
    vncParameterSearch: isEnglish ? "Search Parameters" : "搜索参数",
    vncParameterSearchPlaceholder: isEnglish
      ? "Search by parameter key or group"
      : "按参数名或分组搜索",
    vncResetSection: isEnglish ? "Reset" : "重置",
    vncNoMatchingParams: isEnglish
      ? "No parameters match the current filter."
      : "当前筛选下没有匹配参数。",
    vncModified: isEnglish ? "Modified" : "已修改",
    vncDefaultState: isEnglish ? "Default" : "默认",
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
    username: draft.protocol === "serial" ? "" : draft.username.trim(),
    password:
      supportsSshPrivateKey && draft.sshAuthMode === "privateKey"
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
    rdp:
      draft.protocol === "rdp"
        ? {
            resolution: draft.rdp.resolution.trim() || "1920x1080",
            fullscreen: draft.rdp.fullscreen,
            dynamicResize: draft.rdp.dynamicResize,
            mapClipboard: draft.rdp.mapClipboard,
            localDrives: draft.rdp.localDrives,
            printerRedirect: draft.rdp.printerRedirect,
            smartAcceleration: draft.rdp.smartAcceleration,
            targetFps: Math.max(1, Math.min(144, Math.round(Number(draft.rdp.targetFps) || 30))),
            domain: draft.rdp.domain.trim(),
            backupTargets: draft.rdp.backupTargets.trim(),
            colorDepth: draft.rdp.colorDepth,
            audioMode: draft.rdp.audioMode,
            adminMode: draft.rdp.adminMode,
            securityMode: "autoSecure",
            legacyRdpSecurityEnabled: draft.rdp.legacyRdpSecurityEnabled,
            tlsValidation: draft.rdp.tlsValidation,
            autoReconnect: draft.rdp.autoReconnect,
            connectTimeoutMs: Math.max(1000, Math.min(60000, Math.round(Number(draft.rdp.connectTimeoutMs) || 8000))),
            healthCheckMs: Math.max(1000, Math.min(60000, Math.round(Number(draft.rdp.healthCheckMs) || 5000))),
          }
        : {
            securityMode: "autoSecure",
            legacyRdpSecurityEnabled: false,
            tlsValidation: "systemOrTrustStore",
            resolution: "1920x1080",
            fullscreen: false,
            dynamicResize: true,
            mapClipboard: true,
            localDrives: false,
            printerRedirect: false,
            smartAcceleration: true,
            targetFps: 30,
            domain: "",
            backupTargets: "",
            colorDepth: "32",
            audioMode: "redirect",
            adminMode: false,
            autoReconnect: true,
            connectTimeoutMs: 8000,
            healthCheckMs: 5000,
          },
    vnc:
      draft.protocol === "vnc"
        ? normalizeVncConfig(draft.vnc)
        : createDefaultVncConfig(),
  };
}
