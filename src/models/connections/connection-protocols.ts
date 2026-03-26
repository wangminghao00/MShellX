import type { ConnectionProtocol } from "@models/connections/connection-types";

export type ProtocolFamily =
  | "ssh"
  | "telnet"
  | "rlogin"
  | "serial"
  | "rdp"
  | "vnc"
  | "webrtc";
export type ProtocolCategory = "shell" | "desktop";

export interface ConnectionProtocolMeta {
  value: ConnectionProtocol;
  family: ProtocolFamily;
  category: ProtocolCategory;
  defaultPort: number;
  labelEn: string;
  labelZh: string;
  descEn: string;
  descZh: string;
  usernameRequired: boolean;
  interactiveSupported: boolean;
}

export const CONNECTION_PROTOCOLS: readonly ConnectionProtocolMeta[] = [
  {
    value: "ssh",
    family: "ssh",
    category: "shell",
    defaultPort: 22,
    labelEn: "SSH",
    labelZh: "SSH",
    descEn: "Secure shell",
    descZh: "安全终端",
    usernameRequired: true,
    interactiveSupported: true,
  },
  {
    value: "mosh",
    family: "ssh",
    category: "shell",
    defaultPort: 60001,
    labelEn: "MOSH",
    labelZh: "MOSH",
    descEn: "Mobile shell",
    descZh: "移动终端",
    usernameRequired: true,
    interactiveSupported: false,
  },
  {
    value: "telnet",
    family: "telnet",
    category: "shell",
    defaultPort: 23,
    labelEn: "Telnet",
    labelZh: "Telnet",
    descEn: "Legacy remote terminal",
    descZh: "Legacy remote terminal",
    usernameRequired: true,
    interactiveSupported: false,
  },
  {
    value: "rlogin",
    family: "rlogin",
    category: "shell",
    defaultPort: 513,
    labelEn: "Rlogin",
    labelZh: "Rlogin",
    descEn: "Legacy Unix remote login",
    descZh: "Legacy Unix remote login",
    usernameRequired: true,
    interactiveSupported: false,
  },
  {
    value: "serial",
    family: "serial",
    category: "shell",
    defaultPort: 9600,
    labelEn: "Serial",
    labelZh: "Serial",
    descEn: "Direct serial / COM session",
    descZh: "Direct serial / COM session",
    usernameRequired: false,
    interactiveSupported: false,
  },
  {
    value: "rdp",
    family: "rdp",
    category: "desktop",
    defaultPort: 3389,
    labelEn: "RDP",
    labelZh: "RDP",
    descEn: "Remote desktop",
    descZh: "远程桌面",
    usernameRequired: true,
    interactiveSupported: false,
  },
  {
    value: "vnc",
    family: "vnc",
    category: "desktop",
    defaultPort: 5900,
    labelEn: "VNC",
    labelZh: "VNC",
    descEn: "Virtual network console",
    descZh: "图形控制台",
    usernameRequired: false,
    interactiveSupported: false,
  },
  {
    value: "webrtc",
    family: "webrtc",
    category: "desktop",
    defaultPort: 8080,
    labelEn: "WebRTC",
    labelZh: "WebRTC",
    descEn: "Wayland + PipeWire desktop stream",
    descZh: "Wayland + PipeWire 桌面流",
    usernameRequired: false,
    interactiveSupported: false,
  },
] as const;

const PROTOCOL_META_MAP = new Map<ConnectionProtocol, ConnectionProtocolMeta>(
  CONNECTION_PROTOCOLS.map((item) => [item.value, item]),
);

export function getProtocolMeta(protocol: ConnectionProtocol): ConnectionProtocolMeta {
  return PROTOCOL_META_MAP.get(protocol) ?? PROTOCOL_META_MAP.get("ssh")!;
}

export function getProtocolLabel(protocol: ConnectionProtocol, isEnglish: boolean): string {
  const meta = getProtocolMeta(protocol);
  return isEnglish ? meta.labelEn : meta.labelZh;
}

export function getProtocolDescription(protocol: ConnectionProtocol, isEnglish: boolean): string {
  const meta = getProtocolMeta(protocol);
  return isEnglish ? meta.descEn : meta.descZh;
}

export function isSshLikeProtocol(protocol: ConnectionProtocol): boolean {
  return getProtocolMeta(protocol).family === "ssh";
}

export function isUsernameRequiredProtocol(protocol: ConnectionProtocol): boolean {
  return getProtocolMeta(protocol).usernameRequired;
}

export function defaultPortByProtocolMeta(protocol: ConnectionProtocol): number {
  return getProtocolMeta(protocol).defaultPort;
}
