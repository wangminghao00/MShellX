import type { TranslateFn } from "@i18n/messages";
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
import {
  isCapabilityAvailable,
  isCapabilityConfigurable,
  type ProtocolCapabilityRegistry,
} from "@models/connections/connection-capabilities";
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
  ssh: ["sshGeneral", "sshAuth", "terminal", "sshNetwork"],
  mosh: ["mosh", "proxy"],
  telnet: ["telnet", "proxy"],
  rlogin: ["rlogin", "proxy"],
  serial: ["serial"],
  rdp: ["rdp", "proxy"],
  vnc: ["vncGeneral", "vncSecurity", "vncViewer", "vncPerformance"],
};

const SECTION_ICON: Record<SectionId, LucideIcon> = {
  ssh: Server,
  sshGeneral: Server,
  sshAuth: Server,
  sshNetwork: Server,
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
  sshGeneral: (labels) => labels.sshGeneral,
  sshAuth: (labels) => labels.sshAuth,
  sshNetwork: (labels) => labels.sshNetwork,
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
    retryMaxAttempts: 3,
    retryBackoffBaseMs: 500,
    retryBackoffMaxMs: 5000,
    retryJitterRatio: 0.15,
    routeProbeTimeoutMs: 2000,
    routeHealthWindowMs: 15000,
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
    legacyLoginMode: "interactive",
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
    retryMaxAttempts: node.retryMaxAttempts,
    retryBackoffBaseMs: node.retryBackoffBaseMs,
    retryBackoffMaxMs: node.retryBackoffMaxMs,
    retryJitterRatio: node.retryJitterRatio,
    routeProbeTimeoutMs: node.routeProbeTimeoutMs,
    routeHealthWindowMs: node.routeHealthWindowMs,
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
    legacyLoginMode: node.legacyLoginMode,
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
    retryMaxAttempts: profile.transport.retry.maxAttempts,
    retryBackoffBaseMs: profile.transport.retry.backoffBaseMs,
    retryBackoffMaxMs: profile.transport.retry.backoffMaxMs,
    retryJitterRatio: profile.transport.jitterRatio,
    routeProbeTimeoutMs: profile.transport.routeProbeTimeoutMs,
    routeHealthWindowMs: profile.transport.routeHealthWindowMs,
    tunnelEnabled: profile.tunnel.enabled,
    tunnelHost: profile.tunnel.host,
    tunnelPort: profile.tunnel.port,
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
    case "telnet":
    case "rlogin":
      draft.legacyLoginMode = profile.extension.legacyLoginMode;
      break;
    default:
      break;
  }

  return draft;
}

export function clampPort(value: unknown, fallback: number, max = 65535): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  if (parsed < 1 || parsed > max) return fallback;
  return Math.round(parsed);
}

export function clampConnectionPort(
  value: unknown,
  fallback: number,
  protocol: ConnectionProtocol,
): number {
  return clampPort(value, fallback, protocol === "serial" ? 4_000_000 : 65535);
}

export function defaultSectionByProtocol(protocol: ConnectionProtocol): SectionId {
  return SECTION_ORDER_BY_PROTOCOL[protocol][0] ?? "ssh";
}

export function createConnectionEditorLabels(t: TranslateFn): ConnectionEditorLabels {
  return {
    basic: t("connectionEditor.basic"),
    titleCreate: t("connectionEditor.titleCreate"),
    titleEdit: t("connectionEditor.titleEdit"),
    reset: t("connectionEditor.reset"),
    protocolFirst: t("connectionEditor.protocolFirst"),
    protocolHint: t("connectionEditor.protocolHint"),
    protocolListHint: t("connectionEditor.protocolListHint"),
    protocolSSH: t("connectionEditor.protocolSSH"),
    protocolMOSH: t("connectionEditor.protocolMOSH"),
    protocolTelnet: t("connectionEditor.protocolTelnet"),
    protocolRlogin: t("connectionEditor.protocolRlogin"),
    protocolSerial: t("connectionEditor.protocolSerial"),
    protocolRDP: t("connectionEditor.protocolRDP"),
    protocolVNC: t("connectionEditor.protocolVNC"),
    protocolSSHDesc: t("connectionEditor.protocolSSHDesc"),
    protocolMOSHDesc: t("connectionEditor.protocolMOSHDesc"),
    protocolTelnetDesc: t("connectionEditor.protocolTelnetDesc"),
    protocolRloginDesc: t("connectionEditor.protocolRloginDesc"),
    protocolSerialDesc: t("connectionEditor.protocolSerialDesc"),
    protocolRDPDesc: t("connectionEditor.protocolRDPDesc"),
    protocolVNCDesc: t("connectionEditor.protocolVNCDesc"),
    general: t("connectionEditor.general"),
    options: t("connectionEditor.options"),
    expert: t("connectionEditor.expert"),
    viewer: t("connectionEditor.viewer"),
    performance: t("connectionEditor.performance"),
    common: t("connectionEditor.common"),
    ssh: t("connectionEditor.ssh"),
    sshGeneral: t("connectionEditor.sshGeneral"),
    sshAuth: t("connectionEditor.sshAuth"),
    sshNetwork: t("connectionEditor.sshNetwork"),
    mosh: t("connectionEditor.mosh"),
    telnet: t("connectionEditor.telnet"),
    rlogin: t("connectionEditor.rlogin"),
    serial: t("connectionEditor.serial"),
    terminal: t("connectionEditor.terminal"),
    proxy: t("connectionEditor.proxy"),
    rdp: t("connectionEditor.rdp"),
    vnc: t("connectionEditor.vnc"),
    name: t("connectionEditor.name"),
    host: t("connectionEditor.host"),
    port: t("connectionEditor.port"),
    remark: t("connectionEditor.remark"),
    authentication: t("connectionEditor.authentication"),
    authMode: t("connectionEditor.authMode"),
    authPassword: t("connectionEditor.authPassword"),
    authPrivateKey: t("connectionEditor.authPrivateKey"),
    authKeyboardInteractive: t("connectionEditor.authKeyboardInteractive"),
    authWindowsPassword: t("connectionEditor.authWindowsPassword"),
    authPasswordHint: t("connectionEditor.authPasswordHint"),
    authPrivateKeyHint: t("connectionEditor.authPrivateKeyHint"),
    authKeyboardInteractiveHint: t("connectionEditor.authKeyboardInteractiveHint"),
    username: t("connectionEditor.username"),
    password: t("connectionEditor.password"),
    keyPassphrase: t("connectionEditor.keyPassphrase"),
    keyPassphrasePlaceholder: t("connectionEditor.keyPassphrasePlaceholder"),
    privateKey: t("connectionEditor.privateKey"),
    privateKeyPlaceholder: t("connectionEditor.privateKeyPlaceholder"),
    profileNotePlaceholder: t("connectionEditor.profileNotePlaceholder"),
    terminalEncoding: t("connectionEditor.terminalEncoding"),
    terminalType: t("connectionEditor.terminalType"),
    startupCommand: t("connectionEditor.startupCommand"),
    startupCommandPlaceholder: t("connectionEditor.startupCommandPlaceholder"),
    proxyType: t("connectionEditor.proxyType"),
    proxyTypeNone: t("connectionEditor.proxyTypeNone"),
    proxyHost: t("connectionEditor.proxyHost"),
    proxyHostPlaceholder: t("connectionEditor.proxyHostPlaceholder"),
    proxyPort: t("connectionEditor.proxyPort"),
    proxyUser: t("connectionEditor.proxyUser"),
    proxyUserPlaceholder: t("connectionEditor.proxyUserPlaceholder"),
    proxyPassword: t("connectionEditor.proxyPassword"),
    proxyPasswordPlaceholder: t("connectionEditor.proxyPasswordPlaceholder"),
    tunnel: t("connectionEditor.tunnel"),
    tunnelEnabled: t("connectionEditor.tunnelEnabled"),
    tunnelHost: t("connectionEditor.tunnelHost"),
    tunnelPort: t("connectionEditor.tunnelPort"),
    resolution: t("connectionEditor.resolution"),
    display: t("connectionEditor.display"),
    fullscreen: t("connectionEditor.fullscreen"),
    mapClipboard: t("connectionEditor.mapClipboard"),
    localDrives: t("connectionEditor.localDrives"),
    smartAcceleration: t("connectionEditor.smartAcceleration"),
    sshStrictHostKey: t("connectionEditor.sshStrictHostKey"),
    sshKeepaliveSeconds: t("connectionEditor.sshKeepaliveSeconds"),
    moshSshPort: t("connectionEditor.moshSshPort"),
    moshPredictMode: t("connectionEditor.moshPredictMode"),
    moshServerCommand: t("connectionEditor.moshServerCommand"),
    moshUdpPortRange: t("connectionEditor.moshUdpPortRange"),
    serialDataBits: t("connectionEditor.serialDataBits"),
    serialStopBits: t("connectionEditor.serialStopBits"),
    serialParity: t("connectionEditor.serialParity"),
    serialFlowControl: t("connectionEditor.serialFlowControl"),
    serialLocalEcho: t("connectionEditor.serialLocalEcho"),
    serialRtsOnConnect: t("connectionEditor.serialRtsOnConnect"),
    serialDtrOnConnect: t("connectionEditor.serialDtrOnConnect"),
    legacyLoginMode: t("connectionEditor.legacyLoginMode"),
    legacyLoginModeInteractive: t("connectionEditor.legacyLoginModeInteractive"),
    legacyLoginModeAutoPrompt: t("connectionEditor.legacyLoginModeAutoPrompt"),
    rdpDomain: t("connectionEditor.rdpDomain"),
    rdpColorDepth: t("connectionEditor.rdpColorDepth"),
    rdpAudioMode: t("connectionEditor.rdpAudioMode"),
    rdpAdminMode: t("connectionEditor.rdpAdminMode"),
    rdpBackupTargets: t("connectionEditor.rdpBackupTargets"),
    rdpConnectTimeoutMs: t("connectionEditor.rdpConnectTimeoutMs"),
    rdpDynamicResize: t("connectionEditor.rdpDynamicResize"),
    rdpHealthCheckMs: t("connectionEditor.rdpHealthCheckMs"),
    rdpLegacySecurity: t("connectionEditor.rdpLegacySecurity"),
    rdpPrinterRedirect: t("connectionEditor.rdpPrinterRedirect"),
    rdpTargetFps: t("connectionEditor.rdpTargetFps"),
    rdpTlsValidation: t("connectionEditor.rdpTlsValidation"),
    cancel: t("connectionEditor.cancel"),
    save: t("connectionEditor.save"),
    required: t("connectionEditor.required"),
    sectionHintSSH: t("connectionEditor.sectionHintSSH"),
    sectionHintSSHGeneral: t("connectionEditor.sectionHintSSHGeneral"),
    sectionHintSSHAuth: t("connectionEditor.sectionHintSSHAuth"),
    sectionHintSSHNetwork: t("connectionEditor.sectionHintSSHNetwork"),
    sectionHintMOSH: t("connectionEditor.sectionHintMOSH"),
    sectionHintTelnet: t("connectionEditor.sectionHintTelnet"),
    sectionHintRlogin: t("connectionEditor.sectionHintRlogin"),
    sectionHintSerial: t("connectionEditor.sectionHintSerial"),
    sectionHintTerminal: t("connectionEditor.sectionHintTerminal"),
    sectionHintRDP: t("connectionEditor.sectionHintRDP"),
    sectionHintVNC: t("connectionEditor.sectionHintVNC"),
    authInteractivePasswordPlaceholder: t("connectionEditor.authInteractivePasswordPlaceholder"),
    authDeferredPasswordPlaceholder: t("connectionEditor.authDeferredPasswordPlaceholder"),
    legacyPasswordDeferredPlaceholder: t("connectionEditor.legacyPasswordDeferredPlaceholder"),
    legacyStartupCommandPlaceholder: t("connectionEditor.legacyStartupCommandPlaceholder"),
    legacyRemarkPlaceholder: t("connectionEditor.legacyRemarkPlaceholder"),
    legacyRloginNamePlaceholder: t("connectionEditor.legacyRloginNamePlaceholder"),
    legacyTelnetNamePlaceholder: t("connectionEditor.legacyTelnetNamePlaceholder"),
    legacyHostPlaceholder: t("connectionEditor.legacyHostPlaceholder"),
    legacyRloginUsernamePlaceholder: t("connectionEditor.legacyRloginUsernamePlaceholder"),
    legacyTelnetUsernamePlaceholder: t("connectionEditor.legacyTelnetUsernamePlaceholder"),
    legacyTerminalTypePlaceholder: t("connectionEditor.legacyTerminalTypePlaceholder"),
    serialHostPlaceholder: t("connectionEditor.serialHostPlaceholder"),
    serialRemarkPlaceholder: t("connectionEditor.serialRemarkPlaceholder"),
    serialNamePlaceholder: t("connectionEditor.serialNamePlaceholder"),
    serialParityNone: t("connectionEditor.serialParityNone"),
    serialParityOdd: t("connectionEditor.serialParityOdd"),
    serialParityEven: t("connectionEditor.serialParityEven"),
    serialParityMark: t("connectionEditor.serialParityMark"),
    serialParitySpace: t("connectionEditor.serialParitySpace"),
    serialFlowControlNone: t("connectionEditor.serialFlowControlNone"),
    serialDetectedPorts: t("connectionEditor.serialDetectedPorts"),
    serialRefreshPorts: t("connectionEditor.serialRefreshPorts"),
    serialNoPortsDetected: t("connectionEditor.serialNoPortsDetected"),
    serialSelectDetectedPort: t("connectionEditor.serialSelectDetectedPort"),
    moshClientDetected: t("connectionEditor.moshClientDetected"),
    moshClientMissing: t("connectionEditor.moshClientMissing"),
    moshClientDetectedPath: t("connectionEditor.moshClientDetectedPath"),
    moshClientResolved: t("connectionEditor.moshClientResolved"),
    moshClientInstallHint: t("connectionEditor.moshClientInstallHint"),
    moshNamePlaceholder: t("connectionEditor.moshNamePlaceholder"),
    moshHostPlaceholder: t("connectionEditor.moshHostPlaceholder"),
    moshPasswordPlaceholder: t("connectionEditor.moshPasswordPlaceholder"),
    moshPrivateKeyPlaceholder: t("connectionEditor.moshPrivateKeyPlaceholder"),
    moshPredictAdaptive: t("connectionEditor.moshPredictAdaptive"),
    moshPredictAlways: t("connectionEditor.moshPredictAlways"),
    moshPredictNever: t("connectionEditor.moshPredictNever"),
    moshTerminalTypePlaceholder: t("connectionEditor.moshTerminalTypePlaceholder"),
    moshServerCommandPlaceholder: t("connectionEditor.moshServerCommandPlaceholder"),
    moshUdpPortRangePlaceholder: t("connectionEditor.moshUdpPortRangePlaceholder"),
    rootUsernamePlaceholder: t("connectionEditor.rootUsernamePlaceholder"),
    sshNamePlaceholder: t("connectionEditor.sshNamePlaceholder"),
    sshHostPlaceholder: t("connectionEditor.sshHostPlaceholder"),
    rdpNamePlaceholder: t("connectionEditor.rdpNamePlaceholder"),
    rdpHostPlaceholder: t("connectionEditor.rdpHostPlaceholder"),
    rdpUsernamePlaceholder: t("connectionEditor.rdpUsernamePlaceholder"),
    vncNamePlaceholder: t("connectionEditor.vncNamePlaceholder"),
    vncHostPlaceholder: t("connectionEditor.vncHostPlaceholder"),
    vncParameterSearch: t("connectionEditor.vncParameterSearch"),
    vncParameterSearchPlaceholder: t("connectionEditor.vncParameterSearchPlaceholder"),
    vncResetSection: t("connectionEditor.vncResetSection"),
    vncNoMatchingParams: t("connectionEditor.vncNoMatchingParams"),
    vncModified: t("connectionEditor.vncModified"),
    vncDefaultState: t("connectionEditor.vncDefaultState"),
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
  capabilityRegistry: ProtocolCapabilityRegistry,
): SectionItem[] {
  const sectionIds = SECTION_ORDER_BY_PROTOCOL[protocol].filter((sectionId) => {
    if (sectionId !== "proxy") {
      return true;
    }
    return isCapabilityConfigurable(capabilityRegistry, protocol, "proxy");
  });

  return sectionIds.map((id) => ({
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
    sshGeneral: labels.sectionHintSSHGeneral,
    sshAuth: labels.sectionHintSSHAuth,
    sshNetwork: labels.sectionHintSSHNetwork,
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
  capabilityRegistry: ProtocolCapabilityRegistry,
): ConnectionConfigDraft | null {
  const name = draft.name.trim();
  const host = draft.host.trim();
  const usernameRequired = isUsernameRequiredProtocol(draft.protocol);
  const sshLikeProtocol = isSshLikeProtocol(draft.protocol);
  const supportsCapability = (capability: Parameters<typeof isCapabilityAvailable>[2]) =>
    isCapabilityAvailable(capabilityRegistry, draft.protocol, capability);
  const terminalProtocol = supportsCapability("terminal");
  const proxyEnabled = supportsCapability("proxy");
  const strictIdentityEnabled = supportsCapability("strictRemoteIdentity");
  const keepaliveEnabled = supportsCapability("keepalive");
  const retryEnabled = supportsCapability("retry");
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
    port: clampConnectionPort(
      draft.port,
      defaultPortByProtocol(draft.protocol),
      draft.protocol,
    ),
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
    proxyType: proxyEnabled ? draft.proxyType : "none",
    proxyHost:
      proxyEnabled && draft.proxyType !== "none"
        ? draft.proxyHost.trim()
        : "",
    proxyPort:
      proxyEnabled && draft.proxyType !== "none"
        ? clampPort(draft.proxyPort, 1080)
        : 1080,
    proxyUsername:
      proxyEnabled && draft.proxyType !== "none"
        ? draft.proxyUsername.trim()
        : "",
    proxyPassword:
      proxyEnabled && draft.proxyType !== "none"
        ? draft.proxyPassword
        : "",
    retryMaxAttempts: retryEnabled
      ? Math.max(0, Math.min(20, Math.round(Number(draft.retryMaxAttempts) || 3)))
      : 0,
    retryBackoffBaseMs: retryEnabled
      ? Math.max(
          50,
          Math.min(60000, Math.round(Number(draft.retryBackoffBaseMs) || 500)),
        )
      : 500,
    retryBackoffMaxMs: retryEnabled
      ? Math.max(
          100,
          Math.min(300000, Math.round(Number(draft.retryBackoffMaxMs) || 5000)),
        )
      : 500,
    retryJitterRatio: retryEnabled
      ? Math.max(0, Math.min(1, Number(draft.retryJitterRatio) || 0.15))
      : 0,
    routeProbeTimeoutMs: Math.max(
      250,
      Math.min(120000, Math.round(Number(draft.routeProbeTimeoutMs) || 2000)),
    ),
    routeHealthWindowMs: Math.max(
      1000,
      Math.min(300000, Math.round(Number(draft.routeHealthWindowMs) || 15000)),
    ),
    tunnelEnabled: draft.tunnelEnabled,
    tunnelHost: draft.tunnelEnabled ? draft.tunnelHost.trim() : "",
    tunnelPort: draft.tunnelEnabled ? clampPort(draft.tunnelPort, 22) : 22,
    sshAgentForward: false,
    sshCompression: false,
    sshStrictHostKey: strictIdentityEnabled ? draft.sshStrictHostKey : false,
    sshX11Forward: false,
    sshKeepaliveSeconds: keepaliveEnabled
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
    legacyLoginMode:
      draft.protocol === "telnet" || draft.protocol === "rlogin"
        ? draft.legacyLoginMode
        : "interactive",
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
            adminMode: false,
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
