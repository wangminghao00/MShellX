# Development

## Environment

- Node.js 20+
- pnpm 10+
- Rust toolchain compatible with `src-tauri/Cargo.toml`
- Platform-specific desktop build dependencies required by Tauri

## Install

```bash
pnpm install
```

## Start Development

Web + desktop:

```bash
pnpm run dev
```

Web only:

```bash
pnpm run dev:web
```

## Quality Checks

```bash
pnpm run lint
pnpm run check:arch
pnpm run check:i18n
pnpm run check:lines
```

Rust side:

```bash
cargo check --manifest-path src-tauri/Cargo.toml
```

## Build

```bash
pnpm run build:web
pnpm run build:desktop
```

## Bundle Commands

```bash
pnpm run bundle:windows
pnpm run bundle:macos
pnpm run bundle:linux
```

## Repository Structure

- `src/app`: route entrypoints
- `src/views`: screen-level pages
- `src/components`: reusable UI and domain modules
- `src/hooks`: behavior and runtime integration
- `src/services`: frontend service boundary
- `src/models`: domain types and helper logic
- `src/stores`: shared client state
- `src-tauri`: native runtime, Tauri commands, and protocol services
- `scripts`: quality checks and packaging helpers

## Development Notes

- Keep route wrappers thin. Business composition belongs in `src/views`.
- Reusable interaction logic belongs in `src/hooks`.
- Runtime-facing code should go through `src/services/api` instead of direct command calls in random components.
- New documentation should be added as English/Chinese pairs.
- Visible UI changes should include real screenshots in docs or pull requests.

## Development Preview

![Development workspace preview](./docs/screenshots/workspace.png)

## Known Areas Under Active Refactor

- Oversized workspace and task screens
- Script persistence backend migration
- Transfer orchestration for advanced SFTP workflows
