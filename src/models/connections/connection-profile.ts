import type { ConnectionProtocol, LegacyLoginMode, SshAuthMode } from "./connection-types";
import type { VncConfig } from "./vnc-params";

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
  jitterRatio: number;
  routeProbeTimeoutMs: number;
  routeHealthWindowMs: number;
  transportPriority: string;
  quicEnabled: boolean;
  natMode: "off" | "stun-turn" | "relay";
  stunServers: string;
  turnServers: string;
  relayEndpoint: string;
};

export type TunnelPolicy = {
  enabled: boolean;
  host: string;
  port: number;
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

export type LegacyProtocolExtension = {
  legacyLoginMode: LegacyLoginMode;
};

export type RdpEndpointSettings = {
  domain: string;
  adminMode: boolean;
  backupTargets: string;
};

export type RdpSecuritySettings = {
  securityMode: "autoSecure";
  legacyRdpSecurityEnabled: boolean;
  tlsValidation: "systemOrTrustStore" | "insecureNoValidation";
};

export type RdpDisplaySettings = {
  resolution: string;
  fullscreen: boolean;
  dynamicResize: boolean;
  colorDepth: "16" | "24" | "32";
};

export type RdpGraphicsSettings = {
  smartAcceleration: boolean;
  targetFps: number;
};

export type RdpChannelSettings = {
  clipboard: boolean;
  driveRedirect: boolean;
  printerRedirect: boolean;
  audioOut: "localPlayback" | "remotePlayback" | "mute";
};

export type RdpHighAvailabilitySettings = {
  autoReconnect: boolean;
  connectTimeoutMs: number;
  healthCheckMs: number;
};

export type RdpSettings = {
  endpoint: RdpEndpointSettings;
  security: RdpSecuritySettings;
  display: RdpDisplaySettings;
  graphics: RdpGraphicsSettings;
  channels: RdpChannelSettings;
  highAvailability: RdpHighAvailabilitySettings;
};

export type ProtocolExtension =
  | ({ protocol: "ssh" } & SshProtocolExtension)
  | ({ protocol: "mosh" } & MoshProtocolExtension)
  | ({ protocol: "telnet" } & LegacyProtocolExtension)
  | ({ protocol: "rlogin" } & LegacyProtocolExtension)
  | ({ protocol: "serial" } & SerialProtocolExtension);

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
  tunnel: TunnelPolicy;
  extension?: ProtocolExtension | null;
  rdp?: RdpSettings | null;
  vnc: VncConfig;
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
