import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const args = new Set(process.argv.slice(2));
const skipBuildWeb = args.has("--skip-build-web");
const skipStartup = args.has("--skip-startup");
const releaseMode = args.has("--release");
const startupTimeoutMs = 30000;
let tauriConfigOverridePath = null;
const smokeTargetDir = path.join(
  repoRoot,
  "src-tauri",
  "target",
  releaseMode ? "smoke-desktop-release" : "smoke-desktop",
);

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
  const profileDir = releaseMode ? "release" : "debug";
  const binaryPath = path.join(smokeTargetDir, profileDir, binaryName);
  if (!fs.existsSync(binaryPath)) {
    console.error(`[desktop-build-smoke] Missing ${profileDir} binary: ${binaryPath}`);
    process.exit(1);
  }
  console.log(`[desktop-build-smoke] Binary OK: ${binaryPath}`);
  return binaryPath;
}

function commandExists(command) {
  const result = spawnSync(command, ["--help"], {
    cwd: repoRoot,
    stdio: "ignore",
    shell: process.platform === "win32",
  });
  return result.status === 0 || result.status === 1;
}

function createSmokeReadyFile() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mshellx-smoke-"));
  return path.join(tempRoot, "ready.txt");
}

function removeSmokeArtifacts(readyFile) {
  try {
    fs.rmSync(path.dirname(readyFile), { recursive: true, force: true });
  } catch {
    // best effort
  }
}

function createTauriConfigOverrideIfNeeded() {
  if (!skipBuildWeb) {
    return null;
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mshellx-tauri-config-"));
  const configPath = path.join(tempRoot, "smoke.tauri.override.json");
  fs.writeFileSync(
    configPath,
    JSON.stringify(
      {
        build: {
          beforeBuildCommand: "",
        },
      },
      null,
      2,
    ),
    "utf8",
  );
  tauriConfigOverridePath = configPath;
  return configPath;
}

function cleanupTauriConfigOverride() {
  if (!tauriConfigOverridePath) {
    return;
  }
  try {
    fs.rmSync(path.dirname(tauriConfigOverridePath), { recursive: true, force: true });
  } catch {
    // best effort
  } finally {
    tauriConfigOverridePath = null;
  }
}

function waitForFile(filePath, timeoutMs) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (fs.existsSync(filePath)) {
        clearInterval(timer);
        resolve();
        return;
      }
      if (Date.now() - start >= timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ready file: ${filePath}`));
      }
    }, 200);
  });
}

function waitForExit(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timed out waiting for desktop app to exit (pid=${child.pid ?? "unknown"})`));
    }, timeoutMs);

    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.once("exit", (code, signal) => {
      clearTimeout(timeout);
      resolve({ code, signal });
    });
  });
}

function forceTerminate(child) {
  if (!child.pid) {
    return;
  }
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      cwd: repoRoot,
      stdio: "ignore",
      shell: true,
    });
    return;
  }
  child.kill("SIGKILL");
}

async function runStartupSmoke(binaryPath) {
  console.log("\n==> Launch desktop app and wait for ready signal");

  const readyFile = createSmokeReadyFile();
  const baseEnv = {
    ...process.env,
    CI: "true",
    CARGO_TARGET_DIR: smokeTargetDir,
    MSHELLX_SMOKE_READY_FILE: readyFile,
    MSHELLX_SMOKE_AUTO_EXIT_MS: "1500",
  };

  const spawnArgs =
    process.platform === "linux" && !process.env.DISPLAY
      ? ["-a", binaryPath]
      : [];
  const command =
    process.platform === "linux" && !process.env.DISPLAY
      ? "xvfb-run"
      : binaryPath;

  if (process.platform === "linux" && !process.env.DISPLAY && !commandExists("xvfb-run")) {
    throw new Error("xvfb-run is required for Linux desktop startup smoke");
  }

  console.log(`    ${[command, ...spawnArgs].join(" ")}`);
  const child = spawn(command, spawnArgs, {
    cwd: repoRoot,
    env: baseEnv,
    stdio: "inherit",
    shell: false,
  });

  try {
    await waitForFile(readyFile, startupTimeoutMs);
    const result = await waitForExit(child, startupTimeoutMs);
    if (result.code !== 0) {
      throw new Error(`Desktop app exited with code ${result.code ?? "null"} signal ${result.signal ?? "null"}`);
    }
    console.log("[desktop-build-smoke] Startup OK");
  } catch (error) {
    forceTerminate(child);
    throw error;
  } finally {
    removeSmokeArtifacts(readyFile);
  }
}

runStep("Run frontend smoke assertions", "pnpm", ["test:frontend:smoke"]);

if (!skipBuildWeb) {
  runStep("Build web frontend", "pnpm", ["build:web"]);
}

const tauriBuildArgs = ["tauri", "build", "--no-bundle", "--ci"];
if (!releaseMode) {
  tauriBuildArgs.splice(2, 0, "--debug");
}
const tauriConfigOverride = createTauriConfigOverrideIfNeeded();
if (tauriConfigOverride) {
  tauriBuildArgs.push("--config", tauriConfigOverride);
}

runStep(
  "Build Tauri app without bundles",
  "pnpm",
  tauriBuildArgs,
  { CARGO_TARGET_DIR: smokeTargetDir },
);
const binaryPath = assertBinaryExists();

if (!skipStartup) {
  try {
    await runStartupSmoke(binaryPath);
  } finally {
    cleanupTauriConfigOverride();
  }
} else {
  cleanupTauriConfigOverride();
}

console.log("\n[desktop-build-smoke] OK");
