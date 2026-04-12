import type { ConnectionProtocol } from "@models/connections/connection-types";

type ConnectionErrorContext = {
  labels: ConnectionErrorLabels;
  protocol?: ConnectionProtocol;
  host?: string;
  port?: number;
};

export type ConnectionErrorLabels = {
  remoteProtocol: string;
  portHintRdp: string;
  portHintVnc: string;
  connectionRefused: (params: {
    protocol: string;
    endpoint: string;
    hint: string;
  }) => string;
  connectionTimedOut: (params: {
    protocol: string;
    endpoint: string;
  }) => string;
  hostUnreachable: (params: {
    protocol: string;
    endpoint: string;
  }) => string;
};

function protocolLabel(
  protocol: ConnectionProtocol | undefined,
  labels: ConnectionErrorLabels,
) {
  if (protocol === "rdp") {
    return "RDP";
  }
  if (protocol === "vnc") {
    return "VNC";
  }
  if (protocol === "ssh") {
    return "SSH";
  }
  if (protocol === "mosh") {
    return "MOSH";
  }
  return labels.remoteProtocol;
}

function endpointLabel(host?: string, port?: number) {
  if (!host || !port) {
    return "";
  }
  return `${host}:${port}`;
}

function portHint(
  protocol: ConnectionProtocol | undefined,
  labels: ConnectionErrorLabels,
) {
  if (protocol === "rdp") {
    return labels.portHintRdp;
  }
  if (protocol === "vnc") {
    return labels.portHintVnc;
  }
  return "";
}

export function humanizeConnectionError(
  message: string,
  context: ConnectionErrorContext,
) {
  const lowered = message.toLowerCase();
  const protocol = protocolLabel(context.protocol, context.labels);
  const endpoint = endpointLabel(context.host, context.port);
  const hint = portHint(context.protocol, context.labels);

  if (
    lowered.includes("os error 10061") ||
    lowered.includes("actively refused") ||
    message.includes("积极拒绝") ||
    lowered.includes("connection refused")
  ) {
    return context.labels.connectionRefused({ protocol, endpoint, hint }).trim();
  }

  if (lowered.includes("timed out")) {
    return context.labels.connectionTimedOut({ protocol, endpoint }).trim();
  }

  if (
    lowered.includes("host unreachable") ||
    lowered.includes("network unreachable") ||
    lowered.includes("no route to host")
  ) {
    return context.labels.hostUnreachable({ protocol, endpoint }).trim();
  }

  return message;
}
