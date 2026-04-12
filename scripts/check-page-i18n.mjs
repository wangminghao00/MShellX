import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const targetRoots = [
  "src/app",
  "src/views",
  "src/components/layout",
  "src/components/workspace",
  "src/components/tasks",
  "src/components/settings",
  "src/components/connections",
  "src/components/desktop",
  "src/hooks/workspace",
  "src/models/tasks",
  "src/models/runtime",
  "src/models/workspace",
];

const fileExtensions = new Set([".ts", ".tsx"]);

const rules = [
  {
    name: "inline bilingual branch",
    regex: /isEnglish\s*\?/g,
    allow: [
      {
        file: "src/hooks/workspace/use-workspace-terminals.ts",
        regex: /return isEnglish \? `: \$\{endpoint\}` : `：\$\{endpoint\}`;|return isEnglish \? ` \$\{hint\}` : hint;/g,
      },
    ],
  },
  {
    name: "raw toast string",
    regex: /toast\.(?:info|success|error|warning)\(\s*["'`]/g,
  },
  {
    name: "raw dialog config string",
    regex: /\b(?:title|message|confirmText|cancelText|placeholder)\s*:\s*["'`]/g,
    allow: [
      {
        file: "src/app/layout.tsx",
        regex: /\btitle\s*:\s*"MShellX"/g,
      },
    ],
  },
  {
    name: "raw text prop attribute",
    regex: /\b(?:title|placeholder|aria-label|label)\s*=\s*"[^"{][^"]*"/g,
  },
  {
    name: "raw dialog heading text",
    regex: /<(?:DialogTitle|DialogDescription)[^>]*>\s*[^<{][^<]*<\/(?:DialogTitle|DialogDescription)>/g,
  },
  {
    name: "raw simple markup text",
    regex: /<(?:div|span|p|button|h[1-6])[^>]*>\s*[A-Za-z][^<{]*\s*<\/(?:div|span|p|button|h[1-6])>/g,
    allow: [
      {
        file: "src/components/layout/title-bar.tsx",
        regex: /<span[^>]*>\s*MShellX\s*<\/span>/g,
      },
    ],
  },
];

function collectFiles(rootDir) {
  const result = [];
  if (!fs.existsSync(rootDir)) {
    return result;
  }

  const stack = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const resolved = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(resolved);
        continue;
      }
      if (fileExtensions.has(path.extname(entry.name))) {
        result.push(resolved);
      }
    }
  }
  return result;
}

function normalizeSlashes(value) {
  return value.replace(/\\/g, "/");
}

function removeAllowedMatches(content, relativePath, allowList = []) {
  let next = content;
  for (const allow of allowList) {
    if (normalizeSlashes(relativePath) !== normalizeSlashes(allow.file)) {
      continue;
    }
    next = next.replace(allow.regex, "");
  }
  return next;
}

const files = targetRoots.flatMap((root) => collectFiles(path.join(projectRoot, root)));
const problems = [];

for (const filePath of files) {
  const relativePath = normalizeSlashes(path.relative(projectRoot, filePath));
  const raw = fs.readFileSync(filePath, "utf8");

  for (const rule of rules) {
    const inspected = removeAllowedMatches(raw, relativePath, rule.allow);
    const matches = [...inspected.matchAll(rule.regex)];
    for (const match of matches) {
      const index = match.index ?? 0;
      const before = inspected.slice(0, index);
      const line = before.split("\n").length;
      problems.push({
        file: relativePath,
        line,
        rule: rule.name,
        sample: match[0],
      });
    }
  }
}

if (problems.length > 0) {
  console.error("[page-i18n-check] Found page-chain i18n issues:\n");
  for (const problem of problems) {
    console.error(
      `- ${problem.file}:${problem.line} [${problem.rule}] ${problem.sample}`,
    );
  }
  process.exit(1);
}

console.log("[page-i18n-check] OK: page-chain UI text is sourced through src/i18n.");
