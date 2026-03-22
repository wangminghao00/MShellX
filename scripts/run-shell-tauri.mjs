#!/usr/bin/env node
import { spawn } from "node:child_process";

const [mode, ...extraArgs] = process.argv.slice(2);

if (mode !== "dev" && mode !== "build") {
  console.error("Usage: node scripts/run-shell-tauri.mjs <dev|build> [...args]");
  process.exit(1);
}

const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const child = spawn(
  pnpmCommand,
  [
    "tauri",
    mode,
    "--config",
    "src-tauri/tauri.shell.conf.json",
    ...extraArgs,
  ],
  {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      MSHELLX_FRONTEND_SHELL: "vite-shell",
    },
  },
);

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
