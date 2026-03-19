#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const SRC_ROOT = "src";
const TARGET_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs"]);
const LEGACY_LAYERS = new Set(["state", "types", "lib", "animations", "charts", "gestures"]);
const UNDERSCORE_SEGMENTS = new Set(["_components", "_hooks", "_lib"]);

const LAYER_ALIAS_PREFIXES = [
  "@app/",
  "@views/",
  "@components/",
  "@hooks/",
  "@services/",
  "@stores/",
  "@models/",
  "@styles/",
  "@i18n/",
  "@utils/",
];

const DISALLOWED_TARGETS = {
  views: new Set(["app"]),
  components: new Set(["app", "views"]),
  hooks: new Set(["app", "views"]),
  services: new Set(["app", "views", "components", "hooks", "stores"]),
  stores: new Set(["app", "views", "components", "hooks", "services"]),
  models: new Set(["app", "views", "components", "hooks", "stores", "services"]),
};

function toPosix(value) {
  return value.split(path.sep).join("/");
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
    if (TARGET_EXTS.has(path.extname(current).toLowerCase())) {
      files.push(current);
    }
  }

  return files;
}

function getLayerFromSrcRelative(relativePath) {
  const [layer] = relativePath.split("/");
  return layer ?? "";
}

function getLayerFromSpecifier(specifier) {
  for (const prefix of LAYER_ALIAS_PREFIXES) {
    if (specifier.startsWith(prefix)) {
      return prefix.slice(1, -1);
    }
  }
  if (specifier.startsWith("@/")) {
    const layer = specifier.slice(2).split("/")[0] ?? "";
    return layer;
  }
  return null;
}

function containsForbiddenSegments(specifier) {
  return specifier.split("/").some((segment) => UNDERSCORE_SEGMENTS.has(segment));
}

function getImports(content) {
  const imports = [];
  const patterns = [
    /\bfrom\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(content)) !== null) {
      imports.push(match[1]);
    }
  }
  return imports;
}

function resolveRelativeImport(importerFullPath, specifier) {
  const resolved = path.resolve(path.dirname(importerFullPath), specifier);
  const normalized = toPosix(path.relative(process.cwd(), resolved));
  if (!normalized.startsWith(`${SRC_ROOT}/`)) {
    return null;
  }
  return normalized.slice(`${SRC_ROOT}/`.length);
}

function isPackageImport(specifier) {
  return !specifier.startsWith(".") && !specifier.startsWith("@");
}

function main() {
  const cwd = process.cwd();
  const rootDir = path.resolve(cwd, SRC_ROOT);

  if (!fs.existsSync(rootDir)) {
    console.error(`[arch-check] Source root not found: ${SRC_ROOT}`);
    process.exit(1);
  }

  const files = walkFiles(rootDir);
  const violations = [];

  for (const fullPath of files) {
    const rel = toPosix(path.relative(cwd, fullPath));
    const srcRelative = rel.slice(`${SRC_ROOT}/`.length);
    const importerLayer = getLayerFromSrcRelative(srcRelative);
    const restrictedTargets = DISALLOWED_TARGETS[importerLayer];
    const content = fs.readFileSync(fullPath, "utf8");
    const imports = getImports(content);

    for (const specifier of imports) {
      if (specifier.startsWith("@/")) {
        violations.push(`${rel}: generic alias "${specifier}" is forbidden`);
      }

      if (containsForbiddenSegments(specifier)) {
        violations.push(`${rel}: deprecated private segment in import "${specifier}"`);
      }

      const aliasLayer = getLayerFromSpecifier(specifier);
      if (aliasLayer && LEGACY_LAYERS.has(aliasLayer)) {
        violations.push(`${rel}: legacy layer import "${specifier}" is forbidden`);
      }

      if (specifier.startsWith(".")) {
        const resolved = resolveRelativeImport(fullPath, specifier);
        if (resolved) {
          const targetLayer = getLayerFromSrcRelative(resolved);
          if (LEGACY_LAYERS.has(targetLayer)) {
            violations.push(`${rel}: relative import into legacy layer "${specifier}"`);
          }
          if (containsForbiddenSegments(resolved)) {
            violations.push(`${rel}: relative import into deprecated private path "${specifier}"`);
          }
          if (restrictedTargets?.has(targetLayer)) {
            violations.push(`${rel}: ${importerLayer} layer cannot import ${targetLayer} via "${specifier}"`);
          }
        }
        continue;
      }

      if (isPackageImport(specifier)) {
        continue;
      }

      if (restrictedTargets && aliasLayer && restrictedTargets.has(aliasLayer)) {
        violations.push(`${rel}: ${importerLayer} layer cannot import ${aliasLayer} via "${specifier}"`);
      }
    }
  }

  if (violations.length > 0) {
    console.error(`[arch-check] ${violations.length} violation(s) found:`);
    for (const violation of violations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }

  console.log(`[arch-check] OK (${files.length} files scanned)`);
}

main();
