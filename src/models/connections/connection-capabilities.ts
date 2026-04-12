import type { ConnectionProtocol } from "./connection-types";

export type ConnectionCapability =
  | "terminal"
  | "desktop"
  | "remoteExec"
  | "remoteFs"
  | "portForward"
  | "strictRemoteIdentity"
  | "proxy"
  | "retry"
  | "keepalive";

export interface ProtocolCapabilityState {
  capability: ConnectionCapability;
  declared: boolean;
  configurable: boolean;
  executable: boolean;
  observable: boolean;
}

export interface ProtocolCapabilityRegistryItem {
  protocol: ConnectionProtocol;
  capabilities: ProtocolCapabilityState[];
}

export type ProtocolCapabilityRegistry = ProtocolCapabilityRegistryItem[];

function findCapabilityState(
  registry: ProtocolCapabilityRegistry,
  protocol: ConnectionProtocol,
  capability: ConnectionCapability,
): ProtocolCapabilityState | null {
  const protocolEntry = registry.find((entry) => entry.protocol === protocol);
  if (!protocolEntry) {
    return null;
  }
  return protocolEntry.capabilities.find((item) => item.capability === capability) ?? null;
}

export function isCapabilityConfigurable(
  registry: ProtocolCapabilityRegistry,
  protocol: ConnectionProtocol,
  capability: ConnectionCapability,
): boolean {
  const state = findCapabilityState(registry, protocol, capability);
  return Boolean(state?.declared && state.configurable);
}

export function isCapabilityAvailable(
  registry: ProtocolCapabilityRegistry,
  protocol: ConnectionProtocol,
  capability: ConnectionCapability,
): boolean {
  const state = findCapabilityState(registry, protocol, capability);
  return Boolean(
    state?.declared && state.configurable && state.executable && state.observable,
  );
}

export function resolveProtocolCapabilities(
  registry: ProtocolCapabilityRegistry,
  protocol: ConnectionProtocol,
): ConnectionCapability[] {
  const protocolEntry = registry.find((entry) => entry.protocol === protocol);
  if (!protocolEntry) {
    return [];
  }
  return protocolEntry.capabilities
    .filter((item) => item.declared)
    .map((item) => item.capability);
}
