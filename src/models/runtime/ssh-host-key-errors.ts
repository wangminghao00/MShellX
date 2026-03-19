export type UnknownSshHostKey = {
  host: string;
  port: number;
  keyType: string;
  fingerprintSha256: string;
};

const UNKNOWN_SSH_HOST_KEY_PATTERN =
  /SSH host key is unknown for (.+):(\d+) \(([^ )]+) (SHA256:[^)]+)\)\. Enable TOFU or import the fingerprint\./;

export function parseUnknownSshHostKeyError(
  message: string,
): UnknownSshHostKey | null {
  const match = message.match(UNKNOWN_SSH_HOST_KEY_PATTERN);
  if (!match) {
    return null;
  }

  const port = Number(match[2]);
  if (!Number.isInteger(port) || port <= 0) {
    return null;
  }

  return {
    host: match[1],
    port,
    keyType: match[3],
    fingerprintSha256: match[4],
  };
}
