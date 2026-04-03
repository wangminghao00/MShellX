import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const repoRoot = process.cwd();

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function assertIncludes(relativePath, pattern, message) {
  const source = read(relativePath);
  assert.ok(source.includes(pattern), `${message} (${relativePath})`);
}

function assertExcludes(relativePath, pattern, message) {
  const source = read(relativePath);
  assert.ok(!source.includes(pattern), `${message} (${relativePath})`);
}

assertIncludes(
  "src/views/settings/settings-root-screen.tsx",
  'return "help"',
  "Settings root should resolve /settings/help to the help section",
);
assertExcludes(
  "src/app/help/page.tsx",
  "redirect(",
  "Help route should no longer redirect away from help content",
);
assertExcludes(
  "src/app/settings/help/page.tsx",
  "redirect(",
  "Settings help route should no longer redirect to system settings",
);
assertIncludes(
  "src/app/settings/monitor/page.tsx",
  'redirect("/settings/system")',
  "Settings monitor route should continue redirecting to system settings",
);
assertIncludes(
  "src/views/connections/connections-screen.tsx",
  "nodesLoaded",
  "Connections screen should defer intent handling until the node list is loaded",
);
assertIncludes(
  "src/models/tasks/task-helpers.ts",
  "getTaskSchedulePreview",
  "Task helpers should expose cron validation and preview support",
);
assertIncludes(
  "src/components/ai/global-ai-assistant-panel.tsx",
  "Apply Changes needs a concrete local action",
  "AI assistant should require an explicit apply target",
);
assertIncludes(
  "src/hooks/app/use-config-sync.ts",
  "hostEnvironment.hostPaths.downloadsDir",
  "Config sync should derive the default download path from host environment paths",
);
assertIncludes(
  "src/hooks/workspace/use-workspace-file-panel-ops.ts",
  "ctx.suggestedDownloadPath.trim()",
  "Workspace downloads should fall back to the host downloads directory when no custom path is configured",
);
assertIncludes(
  "src/hooks/workspace/use-workspace-file-panel-ops.ts",
  "isUsableDownloadBasePath",
  "Workspace downloads should ignore invalid persisted download paths before dispatching transfers",
);
assertExcludes(
  "src/hooks/workspace/use-workspace-file-panel-ops.ts",
  "ctx.defaultDownloadPath.trim() || ctx.labels.download",
  "Workspace downloads should not treat the localized download label as a filesystem path fallback",
);
assertIncludes(
  "src/hooks/app/use-config-sync.ts",
  "isUsableDownloadBasePath",
  "Config sync should repair invalid persisted download paths with the host downloads directory",
);
assertIncludes(
  "src/hooks/app/use-config-sync.ts",
  "if (!configHydrated || !hostEnvironmentHydrated) {",
  "Config sync should wait for both config and host environment hydration before repairing persisted download paths",
);
assertIncludes(
  "src/components/layout/title-bar.tsx",
  "hostEnvironment.hostCapabilities.customTitleBar",
  "Title bar should be gated by host capabilities",
);
assertIncludes(
  "src/components/layout/global-quick-panel.tsx",
  "fixed right-4 top-4",
  "Quick panel trigger should have a fallback position when no custom title bar slot exists",
);
assertIncludes(
  "src/services/api/system.ts",
  "system_get_host_environment",
  "System API should expose the host environment command",
);
assertIncludes(
  "src/components/connections/connection-editor/mosh-editor-section.tsx",
  "hostEnvironment.hostTools.moshClientAvailable",
  "MOSH editor should surface local MOSH client diagnostics",
);
assertIncludes(
  "src/components/workspace/workspace-speed-test-dialog.tsx",
  "isWindowsRemoteOs",
  "Speed test dialog should branch on the remote operating system",
);
assertIncludes(
  "src/views/home/home-screen.tsx",
  "STARRED_STORAGE_KEY",
  "Home screen should persist a local star acknowledgement flag",
);
assertIncludes(
  "src/views/home/home-screen.tsx",
  "HomeStarDialog",
  "Home screen should render a dedicated star prompt dialog",
);
assertExcludes(
  "src/components/layout/desktop-web-guard.tsx",
  "contextmenu",
  "Desktop web guard should not block the global context menu anymore",
);

console.log("[frontend-smoke] OK");
