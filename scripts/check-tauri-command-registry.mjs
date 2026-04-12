#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const tauriApiDir = path.join(projectRoot, "src-tauri", "src", "api", "tauri");
const modFile = path.join(tauriApiDir, "mod.rs");

function toPosix(value) {
  return value.split(path.sep).join("/");
}

function collectRegisteredCommands(modContent) {
  const commands = new Set();
  const matches = modContent.matchAll(/\$crate::api::tauri::[a-zA-Z0-9_]+::([a-zA-Z0-9_]+)/g);
  for (const match of matches) {
    commands.add(match[1]);
  }
  return commands;
}

function collectDeclaredCommands(fileContent) {
  const commands = [];
  const matches = fileContent.matchAll(
    /#\[tauri::command\]\s*pub\s+async\s+fn\s+([a-zA-Z0-9_]+)/g,
  );
  for (const match of matches) {
    commands.push(match[1]);
  }
  return commands;
}

function main() {
  if (!fs.existsSync(modFile)) {
    console.error(`[tauri-command-check] Missing file: ${toPosix(path.relative(projectRoot, modFile))}`);
    process.exit(1);
  }

  const modContent = fs.readFileSync(modFile, "utf8");
  const registered = collectRegisteredCommands(modContent);
  const rsFiles = fs
    .readdirSync(tauriApiDir)
    .filter((name) => name.endsWith(".rs") && name !== "mod.rs");

  const unregistered = [];
  for (const fileName of rsFiles) {
    const fullPath = path.join(tauriApiDir, fileName);
    const content = fs.readFileSync(fullPath, "utf8");
    for (const command of collectDeclaredCommands(content)) {
      if (!registered.has(command)) {
        unregistered.push({
          command,
          file: toPosix(path.relative(projectRoot, fullPath)),
        });
      }
    }
  }

  if (unregistered.length > 0) {
    console.error("[tauri-command-check] Found unregistered tauri commands:");
    for (const item of unregistered.sort((left, right) => left.command.localeCompare(right.command))) {
      console.error(`  - ${item.command} (${item.file})`);
    }
    process.exit(1);
  }

  console.log(`[tauri-command-check] OK (${registered.size} commands registered)`);
}

main();
