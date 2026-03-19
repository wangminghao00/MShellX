import type { ConnectionProtocol, SshAuthMode } from "./connection-types";

export type EndpointProfile = {
  host: string;
  port: number;
  username: string;
};

export type ProfileCommon = {
  endpoint: EndpointProfile;
  remark: string;
};

export type RetryPolicy = {
  maxAttempts: number;
  backoffBaseMs: number;
  backoffMaxMs: number;
};

export type TransportPolicy = {
  proxyType: "none" | "http" | "socks5";
  proxyHost: string;
  proxyPort: number;
  proxyUsername: string;
  keepaliveSeconds: number;
  retry: RetryPolicy;
  transportPriority: string;
  quicEnabled: boolean;
  natMode: "off" | "stun-turn" | "relay";
  stunServers: string;
  turnServers: string;
  relayEndpoint: string;
};

export type SecurityPolicy = {
  strictRemoteIdentity: boolean;
  tlsMode: "auto" | "off" | "require";
  tlsServerName: string;
};

export type TerminalPolicy = {
  terminalEncoding: string;
  terminalType: string;
  startupCommand: string;
};

export type AuthPolicy = {
  authMode: SshAuthMode;
  passwordSecretRef?: string | null;
  privateKeySecretRef?: string | null;
  privateKeyPassphraseSecretRef?: string | null;
};

export type SecretRefs = {
  proxyPasswordSecretRef?: string | null;
  relayTokenSecretRef?: string | null;
};

export type SshProtocolExtension = {
  agentForward: boolean;
  compression: boolean;
  x11Forward: boolean;
};

export type MoshProtocolExtension = {
  sshPort: number;
  predictMode: "adaptive" | "always" | "never";
  serverCommand: string;
  udpPortRange: string;
};

export type SerialProtocolExtension = {
  dataBits: 5 | 6 | 7 | 8;
  stopBits: "1" | "1.5" | "2";
  parity: "none" | "odd" | "even" | "mark" | "space";
  flowControl: "none" | "xon-xoff" | "rts-cts" | "dsr-dtr";
  localEcho: boolean;
  rtsOnConnect: boolean;
  dtrOnConnect: boolean;
};

export type RdpProtocolExtension = {
  resolution: string;
  fullscreen: boolean;
  mapClipboard: boolean;
  localDrives: boolean;
  smartAcceleration: boolean;
  domain: string;
  colorDepth: "16" | "24" | "32";
  audioMode: "redirect" | "local" | "mute";
  adminMode: boolean;
};

export type VncProtocolExtension = {
  schemaVersion: number;
  labels: string[];
  viewOnly: boolean;
  sharedSession: boolean;
  fullscreen: boolean;
  mapClipboard: boolean;
  pictureQuality: "auto" | "lossless" | "high" | "balanced" | "low";
  scalingMode: "fit" | "fill" | "actual" | "custom";
  preserveAspectRatio: boolean;
  keyPassthrough: boolean;
  preferredEncoding: "auto" | "tight" | "zrle" | "hextile" | "raw";
  colorLevel: "full" | "high" | "medium" | "low";
  compressionLevel: number;
  qualityLevel: number;
  cursorMode: "remote" | "local" | "dot";
  authMode:
    | "auto"
    | "vncPassword"
    | "userPass"
    | "none"
    | "sso"
    | "smartcard";
  encryptionPolicy:
    | "serverChoice"
    | "alwaysMaximum"
    | "alwaysOn"
    | "preferOn"
    | "preferOff";
  tlsServerName: string;
  advancedOptions: Record<string, { value: string | number | boolean; useAppPreference: boolean }>;
};

export type ProtocolExtension =
  | ({ protocol: "ssh" } & SshProtocolExtension)
  | ({ protocol: "mosh" } & MoshProtocolExtension)
  | { protocol: "telnet" }
  | { protocol: "rlogin" }
  | ({ protocol: "serial" } & SerialProtocolExtension)
  | ({ protocol: "rdp" } & RdpProtocolExtension)
  | ({ protocol: "vnc" } & VncProtocolExtension);

export type ConnectionProfile = {
  profileId: string;
  nodeId: string;
  name: string;
  parentId?: string | null;
  protocol: ConnectionProtocol;
  common: ProfileCommon;
  transport: TransportPolicy;
  security: SecurityPolicy;
  terminal: TerminalPolicy;
  auth: AuthPolicy;
  secretRefs: SecretRefs;
  extension: ProtocolExtension;
  createdAt: number;
  updatedAt: number;
};

export type ProfileSecretPayload = {
  password?: string;
  privateKey?: string;
  privateKeyPassphrase?: string;
  proxyPassword?: string;
  relayToken?: string;
};
