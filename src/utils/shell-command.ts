export function escapeShellSingleQuotes(value: string) {
  return value.replace(/'/g, `'\"'\"'`);
}

export function escapePowerShellSingleQuotes(value: string) {
  return value.replace(/'/g, "''");
}

export function isWindowsTargetOs(value?: string) {
  return typeof value === "string" && value.toLowerCase().includes("windows");
}
