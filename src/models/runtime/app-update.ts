export type AppUpdateManifest = {
  version: string;
  notes?: string;
  pub_date?: string;
  url?: string;
  signature?: string;
};

function normalizeVersion(version: string) {
  return version.trim().replace(/^v/i, "");
}

function compareSemver(left: string, right: string) {
  const leftParts = normalizeVersion(left).split(".").map((part) => Number.parseInt(part, 10) || 0);
  const rightParts = normalizeVersion(right).split(".").map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(leftParts.length, rightParts.length);

  for (let index = 0; index < length; index += 1) {
    const leftValue = leftParts[index] ?? 0;
    const rightValue = rightParts[index] ?? 0;
    if (leftValue > rightValue) return 1;
    if (leftValue < rightValue) return -1;
  }

  return 0;
}

export function isVersionNewer(currentVersion: string, nextVersion: string) {
  return compareSemver(nextVersion, currentVersion) > 0;
}
