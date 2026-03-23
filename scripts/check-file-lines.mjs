#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const DEFAULT_MAX = 800;
const DEFAULT_ROOT = "src";
const DEFAULT_BASELINE = "scripts/line-limit-baseline.json";
const TARGET_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".rs"]);

function parseArgs(argv) {
  const parsed = {
    max: DEFAULT_MAX,
    root: DEFAULT_ROOT,
    baseline: DEFAULT_BASELINE,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg) continue;
    if (arg === "--max") {
      const raw = argv[index + 1];
      if (raw) {
        parsed.max = Number.parseInt(raw, 10);
        index += 1;
      }
      continue;
    }
    if (arg === "--root") {
      const raw = argv[index + 1];
      if (raw) {
        parsed.root = raw;
        index += 1;
      }
      continue;
    }
    if (arg === "--baseline") {
      const raw = argv[index + 1];
      if (raw) {
        parsed.baseline = raw;
        index += 1;
      }
    }
  }

  if (!Number.isFinite(parsed.max) || parsed.max <= 0) {
    throw new Error(`Invalid --max value: ${String(parsed.max)}`);
  }
  return parsed;
}

function toPosixRelative(cwd, fullPath) {
  return path.relative(cwd, fullPath).split(path.sep).join("/");
}

function walkFiles(rootDir) {
  const files = [];
  const stack = [rootDir];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    const stats = fs.statSync(current);
    if (stats.isDirectory()) {
      const entries = fs.readdirSync(current, { withFileTypes: true });
      for (const entry of entries) {
        stack.push(path.join(current, entry.name));
      }
      continue;
    }

    const ext = path.extname(current).toLowerCase();
    if (TARGET_EXTS.has(ext)) {
      files.push(current);
    }
  }

  return files;
}

function countLines(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  if (content.length === 0) return 0;
  return content.split(/\r?\n/).length;
}

function loadBaseline(cwd, baselinePath) {
  const fullPath = path.resolve(cwd, baselinePath);
  if (!fs.existsSync(fullPath)) {
    return { allowlist: {} };
  }
  const raw = fs.readFileSync(fullPath, "utf8");
  const parsed = JSON.parse(raw);
  const allowlist = parsed?.allowlist && typeof parsed.allowlist === "object" ? parsed.allowlist : {};
  return { allowlist };
}

function main() {
  const cwd = process.cwd();
  const args = parseArgs(process.argv.slice(2));
  const root = path.resolve(cwd, args.root);
  const { allowlist } = loadBaseline(cwd, args.baseline);

  if (!fs.existsSync(root)) {
    console.error(`[line-check] Root not found: ${args.root}`);
    process.exit(1);
  }

  const files = walkFiles(root);
  const violations = [];
  let scanned = 0;

  for (const fullPath of files) {
    const rel = toPosixRelative(cwd, fullPath);
    const lines = countLines(fullPath);
    scanned += 1;

    if (lines <= args.max) continue;

    const baselineMax = allowlist[rel];
    if (typeof baselineMax === "number") {
      if (lines > baselineMax) {
        violations.push(
          `${rel}: ${lines} lines (legacy max ${baselineMax}, hard max ${args.max})`
        );
      }
      continue;
    }

    violations.push(`${rel}: ${lines} lines (hard max ${args.max})`);
  }

  if (violations.length > 0) {
    console.error(`[line-check] ${violations.length} violation(s) found in ${scanned} file(s):`);
    for (const line of violations) {
      console.error(`  - ${line}`);
    }
    process.exit(1);
  }

  console.log(`[line-check] OK (${scanned} files, max ${args.max})`);
}

main();

