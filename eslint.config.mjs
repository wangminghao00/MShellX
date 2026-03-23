import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";

const legacyPatterns = [
  {
    group: ["@/*"],
    message:
      "Use layered aliases like @app, @views, @components, @hooks, @services, @stores, @models, @styles, @i18n or @utils instead of the generic @/ alias.",
  },
  {
    group: [
      "@/state/*",
      "@/types/*",
      "@/lib/*",
      "@/animations/*",
      "@/charts/*",
      "@/gestures/*",
    ],
    message:
      "Import from the new models/hooks/services/components layers instead of legacy top-level folders.",
  },
  {
    group: ["@app/**/_components/*", "@app/**/_hooks/*", "@app/**/_lib/*"],
    message:
      "Route-private underscore directories are deprecated. Move code into views/components/hooks/models.",
  },
];

const createRestrictedImportsRule = (patterns = []) => [
  "error",
  {
    patterns: [...legacyPatterns, ...patterns],
  },
];

export default [
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "out-shell/**",
      "build/**",
      "src-tauri/target/**",
      "coverage/**",
      "*.tsbuildinfo",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,js,jsx,mjs,mts}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": "off",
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
          group: [
            "@app/*",
            "@views/*",
            "@components/*",
            "@hooks/*",
            "@stores/*",
          ],
          message:
            "Services may depend only on models, services, utils and i18n.",
        },
      ]),
    },
  },
  {
    files: ["src/models/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": createRestrictedImportsRule([
        {
          group: [
            "@app/*",
            "@views/*",
            "@components/*",
            "@hooks/*",
            "@stores/*",
            "@services/*",
          ],
          message:
            "Models must stay pure and not depend on app, view, component, hook, store or service layers.",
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
          message:
            "Views are composed by the app and must not depend on app internals.",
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
];
