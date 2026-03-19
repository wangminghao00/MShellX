# Contributing

Thanks for contributing to MShellX.

## Platform

The first public collaboration platform is Gitee.

Please submit issues and pull requests through the Gitee repository.

## Before You Start

- Read the project README and architecture notes
- Check whether a similar issue already exists
- Keep changes scoped and reviewable

## Development Setup

```bash
pnpm install
pnpm run dev
```

## Required Checks

```bash
pnpm run lint
pnpm run check:arch
pnpm run check:i18n
pnpm run check:lines
cargo check --manifest-path src-tauri/Cargo.toml
```

## Pull Request Expectations

- Describe what changed and why
- Include real screenshots when UI changes are visible
- Update both English and Chinese documentation when public behavior changes
- Do not introduce new dead files, placeholder logic, or duplicate abstractions

## Documentation Rule

Public-facing documents must be maintained as paired files:

- English: `*.md`
- Chinese: `*.zh-CN.md`

## Scope Rule

Prefer focused PRs:

- one feature
- one cleanup theme
- one documentation batch

## Code Quality Notes

- Preserve valid layering between `src/app`, `src/views`, `src/components`, and `src/hooks`
- Remove truly unused code instead of leaving commented or dead branches
- If a feature is incomplete, document it in `ROADMAP.md` instead of hiding it
