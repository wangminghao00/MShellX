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
  'return "monitor"',
  "Settings root should resolve /settings/monitor to the monitor section",
);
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
assertExcludes(
  "src/app/settings/monitor/page.tsx",
  "redirect(",
  "Settings monitor route should no longer redirect to system settings",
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
assertExcludes(
  "src/components/layout/desktop-web-guard.tsx",
  "contextmenu",
  "Desktop web guard should not block the global context menu anymore",
);

console.log("[frontend-smoke] OK");
