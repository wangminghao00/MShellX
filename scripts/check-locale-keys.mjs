import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const projectRoot = process.cwd();
const localeDir = path.join(projectRoot, "src", "i18n", "locales");

const localeFiles = [
  { locale: "en-US", file: path.join(localeDir, "en-US.ts") },
  { locale: "zh-CN", file: path.join(localeDir, "zh-CN.ts") },
  { locale: "zh-TW", file: path.join(localeDir, "zh-TW.ts") },
];

function loadLocaleObject(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const match = raw.match(/export const\s+\w+\s*=\s*([\s\S]*?)\s+as const;\s*$/);
  if (!match) {
    throw new Error(`Could not parse locale object from ${filePath}`);
  }

  const expression = `(${match[1]})`;
  const script = new vm.Script(expression, { filename: filePath });
  return script.runInNewContext({});
}

function collectPaths(value, prefix = "") {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return [prefix];
  }

  const entries = Object.entries(value);
  if (entries.length === 0) {
    return [prefix];
  }

  return entries.flatMap(([key, child]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    return collectPaths(child, next);
  });
}

const localeMaps = new Map(
  localeFiles.map(({ locale, file }) => [locale, loadLocaleObject(file)])
);

const baselineLocale = "en-US";
const baselinePaths = new Set(collectPaths(localeMaps.get(baselineLocale)));

let hasProblem = false;

for (const { locale } of localeFiles) {
  if (locale === baselineLocale) continue;

  const paths = new Set(collectPaths(localeMaps.get(locale)));
  const missing = [...baselinePaths].filter((item) => !paths.has(item));
  const extra = [...paths].filter((item) => !baselinePaths.has(item));

  if (missing.length || extra.length) {
    hasProblem = true;
    console.log(`\n[locale-check] ${locale}`);
    if (missing.length) {
      console.log("  Missing keys:");
      for (const item of missing) console.log(`    - ${item}`);
    }
    if (extra.length) {
      console.log("  Extra keys:");
      for (const item of extra) console.log(`    - ${item}`);
    }
  }
}

if (hasProblem) {
  console.error("\n[locale-check] Locale key mismatch detected.");
  process.exit(1);
}

console.log("[locale-check] OK: all locale key paths match en-US baseline.");
