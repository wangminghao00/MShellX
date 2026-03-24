import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const bundleRoot = path.join(repoRoot, "src-tauri", "target", "release", "bundle");
const startupTimeoutMs = 30000;
const args = new Set(process.argv.slice(2));
const skipRuntime = args.has("--skip-runtime");

function collectFiles(rootDir, predicate) {
  if (!fs.existsSync(rootDir)) {
    return [];
  }

  const results = [];
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath, predicate));
      continue;
    }
    if (predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

function assertArtifacts(relativeDir, label, predicate) {
  const dir = path.join(bundleRoot, relativeDir);
  const files = collectFiles(dir, predicate);
  if (files.length === 0) {
    throw new Error(`Missing ${label} artifacts under ${dir}`);
  }

  console.log(`\n==> ${label}`);
  for (const file of files) {
    const sizeMb = (fs.statSync(file).size / (1024 * 1024)).toFixed(2);
    console.log(`    ${file} (${sizeMb} MB)`);
  }

  return files;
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
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mshellx-bundle-smoke-"));
  return path.join(tempRoot, "ready.txt");
}

function removeSmokeArtifacts(readyFile) {
  try {
    fs.rmSync(path.dirname(readyFile), { recursive: true, force: true });
  } catch {
    // best effort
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
      reject(new Error(`Timed out waiting for bundle smoke process to exit (pid=${child.pid ?? "unknown"})`));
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

async function runStartupSmoke(binaryPath, cwd = repoRoot) {
  const readyFile = createSmokeReadyFile();
  const env = {
    ...process.env,
    CI: "true",
    MSHELLX_SMOKE_READY_FILE: readyFile,
    MSHELLX_SMOKE_AUTO_EXIT_MS: "1500",
  };

  const needsXvfb = process.platform === "linux" && !process.env.DISPLAY;
  if (needsXvfb && !commandExists("xvfb-run")) {
    throw new Error("xvfb-run is required for Linux bundle startup smoke");
  }

  const command = needsXvfb ? "xvfb-run" : binaryPath;
  const spawnArgs = needsXvfb ? ["-a", binaryPath] : [];

  console.log(`\n==> Launch bundle runtime`);
  console.log(`    ${[command, ...spawnArgs].join(" ")}`);

  const child = spawn(command, spawnArgs, {
    cwd,
    env,
    stdio: "inherit",
    shell: false,
  });

  try {
    await waitForFile(readyFile, startupTimeoutMs);
    const result = await waitForExit(child, startupTimeoutMs);
    if (result.code !== 0) {
      throw new Error(`Bundle runtime exited with code ${result.code ?? "null"} signal ${result.signal ?? "null"}`);
    }
    console.log("[desktop-bundle-smoke] Startup OK");
  } catch (error) {
    forceTerminate(child);
    throw error;
  } finally {
    removeSmokeArtifacts(readyFile);
  }
}

function resolveMacAppExecutable(appPath) {
  const macOsDir = path.join(appPath, "Contents", "MacOS");
  const entries = fs.existsSync(macOsDir)
    ? fs.readdirSync(macOsDir, { withFileTypes: true })
    : [];
  const executable = entries.find((entry) => entry.isFile());
  if (!executable) {
    throw new Error(`No executable found under ${macOsDir}`);
  }
  return path.join(macOsDir, executable.name);
}

function resolveNewestExistingFile(candidates) {
  return candidates
    .filter((file) => fs.existsSync(file))
    .sort((left, right) => {
      const leftTime = fs.statSync(left).mtimeMs;
      const rightTime = fs.statSync(right).mtimeMs;
      return rightTime - leftTime;
    })[0] ?? null;
}

async function main() {
  switch (process.platform) {
    case "win32": {
      assertArtifacts("nsis", "NSIS bundle", (file) => file.toLowerCase().endsWith(".exe"));
      assertArtifacts("msi", "MSI bundle", (file) => file.toLowerCase().endsWith(".msi"));
      if (!skipRuntime) {
        const exePath = resolveNewestExistingFile([
          path.join(repoRoot, "src-tauri", "target", "release", "mshellx.exe"),
          path.join(repoRoot, "src-tauri", "target", "smoke-desktop-release", "release", "mshellx.exe"),
        ]);
        if (!exePath) {
          throw new Error("Missing release executable for Windows bundle smoke");
        }
        await runStartupSmoke(exePath);
      }
      break;
    }
    case "darwin": {
      const apps = assertArtifacts("macos", "macOS app bundle", (file) => file.endsWith(".app"));
      assertArtifacts("dmg", "macOS dmg", (file) => file.endsWith(".dmg"));
      if (!skipRuntime) {
        const appExecutable = resolveMacAppExecutable(apps[0]);
        await runStartupSmoke(appExecutable, path.dirname(appExecutable));
      }
      break;
    }
    case "linux": {
      const appImages = assertArtifacts("appimage", "Linux AppImage", (file) => file.endsWith(".AppImage"));
      assertArtifacts("deb", "Linux deb", (file) => file.endsWith(".deb"));
      if (!skipRuntime) {
        fs.chmodSync(appImages[0], 0o755);
        await runStartupSmoke(appImages[0], path.dirname(appImages[0]));
      }
      break;
    }
    default:
      throw new Error(`Unsupported bundle smoke platform: ${process.platform}`);
  }

  console.log("\n[desktop-bundle-smoke] OK");
}

await main();
