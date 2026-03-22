import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const legacyPatterns = [
  {
    group: ["@/*"],
    message: "Use layered aliases like @components, @hooks, @services, @stores, @models, @views, @utils, or @i18n instead of the generic @/ alias.",
  },
  {
    group: ["@/state/*", "@/types/*", "@/lib/*", "@/animations/*", "@/charts/*", "@/gestures/*"],
    message: "Import from the new models/hooks/services/components layers instead of legacy top-level folders.",
  },
  {
    group: ["@/app/**/_components/*", "@/app/**/_hooks/*", "@/app/**/_lib/*"],
    message: "Route-private underscore directories are deprecated. Move code into views/components/hooks/models.",
  },
  {
    group: ["@app/**/_components/*", "@app/**/_hooks/*", "@app/**/_lib/*"],
    message: "Route-private underscore directories are deprecated. Move code into views/components/hooks/models.",
  },
  {
    group: ["@app/*"],
    importNames: ["*"],
    message: "Only route entrypoints should depend on app/* internals.",
  },
];

const createRestrictedImportsRule = (patterns = []) => [
  "error",
  {
    patterns: [...legacyPatterns, ...patterns],
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-imports": createRestrictedImportsRule(),
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": createRestrictedImportsRule([
        {
          group: ["@app/*", "@views/*"],
          message: "Components must not depend on app or view layers.",
        },
      ]),
    },
  },
  {
    files: ["src/hooks/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": createRestrictedImportsRule([
        {
          group: ["@app/*", "@views/*"],
          message: "Hooks must not depend on app or view layers.",
        },
      ]),
    },
  },
  {
    files: ["src/services/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": createRestrictedImportsRule([
        {
          group: ["@app/*", "@views/*", "@components/*", "@hooks/*", "@stores/*"],
          message: "Services may depend only on models, services, utils, and i18n.",
        },
      ]),
    },
  },
  {
    files: ["src/models/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": createRestrictedImportsRule([
        {
          group: ["@app/*", "@views/*", "@components/*", "@hooks/*", "@stores/*", "@services/*"],
          message: "Models must stay pure and not depend on app, view, component, hook, store, or service layers.",
        },
      ]),
    },
  },
  {
    files: ["src/views/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": createRestrictedImportsRule([
        {
          group: ["@app/*"],
          message: "Views are composed by app routes and must not depend on app internals.",
        },
      ]),
    },
  },
  {
    files: ["scripts/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "out-shell/**",
    "build/**",
    "next-env.d.ts",
    // Tauri / Rust build outputs:
    "src-tauri/target/**",
  ]),
]);

export default eslintConfig;

