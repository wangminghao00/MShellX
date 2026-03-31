import type { TranslateFn } from "@i18n/messages";
import type { ConnectionProtocol } from "@models/connections/connection-types";

export type ProtocolFamily =
  | "ssh"
  | "telnet"
  | "rlogin"
  | "serial"
  | "rdp"
  | "vnc";
export type ProtocolCategory = "shell" | "desktop";

export interface ConnectionProtocolMeta {
  value: ConnectionProtocol;
  family: ProtocolFamily;
  category: ProtocolCategory;
  defaultPort: number;
  usernameRequired: boolean;
  interactiveSupported: boolean;
}

export const CONNECTION_PROTOCOLS: readonly ConnectionProtocolMeta[] = [
  {
    value: "ssh",
    family: "ssh",
    category: "shell",
    defaultPort: 22,
    usernameRequired: true,
    interactiveSupported: true,
  },
  {
    value: "mosh",
    family: "ssh",
    category: "shell",
    defaultPort: 60001,
    usernameRequired: true,
    interactiveSupported: false,
  },
  {
    value: "telnet",
    family: "telnet",
    category: "shell",
    defaultPort: 23,
    usernameRequired: true,
    interactiveSupported: false,
  },
  {
    value: "rlogin",
    family: "rlogin",
    category: "shell",
    defaultPort: 513,
    usernameRequired: true,
    interactiveSupported: false,
  },
  {
    value: "serial",
    family: "serial",
    category: "shell",
    defaultPort: 9600,
    usernameRequired: false,
    interactiveSupported: false,
  },
  {
    value: "rdp",
    family: "rdp",
    category: "desktop",
    defaultPort: 3389,
    usernameRequired: true,
    interactiveSupported: false,
  },
  {
    value: "vnc",
    family: "vnc",
    category: "desktop",
    defaultPort: 5900,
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

function protocolLabelKey(protocol: ConnectionProtocol): string {
  switch (protocol) {
    case "ssh":
      return "connectionEditor.protocolSSH";
    case "mosh":
      return "connectionEditor.protocolMOSH";
    case "telnet":
      return "connectionEditor.protocolTelnet";
    case "rlogin":
      return "connectionEditor.protocolRlogin";
    case "serial":
      return "connectionEditor.protocolSerial";
    case "rdp":
      return "connectionEditor.protocolRDP";
    case "vnc":
      return "connectionEditor.protocolVNC";
  }
}

function protocolDescriptionKey(protocol: ConnectionProtocol): string {
  switch (protocol) {
    case "ssh":
      return "connectionEditor.protocolSSHDesc";
    case "mosh":
      return "connectionEditor.protocolMOSHDesc";
    case "telnet":
      return "connectionEditor.protocolTelnetDesc";
    case "rlogin":
      return "connectionEditor.protocolRloginDesc";
    case "serial":
      return "connectionEditor.protocolSerialDesc";
    case "rdp":
      return "connectionEditor.protocolRDPDesc";
    case "vnc":
      return "connectionEditor.protocolVNCDesc";
  }
}

export function getProtocolLabel(protocol: ConnectionProtocol, t: TranslateFn): string {
  return t(protocolLabelKey(protocol));
}

export function getProtocolDescription(
  protocol: ConnectionProtocol,
  t: TranslateFn,
): string {
  return t(protocolDescriptionKey(protocol));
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
