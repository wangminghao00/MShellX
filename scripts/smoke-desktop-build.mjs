import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const smokeTargetDir = path.join(repoRoot, "src-tauri", "target", "smoke-desktop");
const args = new Set(process.argv.slice(2));
const skipBuildWeb = args.has("--skip-build-web");

function runStep(title, command, commandArgs, extraEnv = {}) {
  console.log(`\n==> ${title}`);
  console.log(`    ${[command, ...commandArgs].join(" ")}`);
  const result = spawnSync(command, commandArgs, {
    cwd: repoRoot,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      CI: "true",
      ...extraEnv,
    },
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function assertBinaryExists() {
  const binaryName = process.platform === "win32" ? "mshellx.exe" : "mshellx";
  const binaryPath = path.join(smokeTargetDir, "debug", binaryName);
  if (!fs.existsSync(binaryPath)) {
    console.error(`[desktop-build-smoke] Missing debug binary: ${binaryPath}`);
    process.exit(1);
  }
  console.log(`[desktop-build-smoke] Binary OK: ${binaryPath}`);
}

runStep("Run frontend smoke assertions", "pnpm", ["test:frontend:smoke"]);

if (!skipBuildWeb) {
  runStep("Build web frontend", "pnpm", ["build:web"]);
}

runStep(
  "Build Tauri app without bundles",
  "pnpm",
  ["tauri", "build", "--debug", "--no-bundle", "--ci"],
  { CARGO_TARGET_DIR: smokeTargetDir },
);
assertBinaryExists();

console.log("\n[desktop-build-smoke] OK");
