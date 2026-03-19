# Release

## Release Target

The first public open source release is published on Gitee.

## Pre-Release Checklist

- Update `CHANGELOG.md` and `CHANGELOG.zh-CN.md`
- Verify version fields in:
  `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`
- Run all required checks:

```bash
pnpm run lint
pnpm run check:arch
pnpm run check:i18n
pnpm run check:lines
cargo check --manifest-path src-tauri/Cargo.toml
```

- Verify root documentation links
- Confirm screenshots and bilingual docs are current

## Build and Bundle

Desktop build:

```bash
pnpm run build:desktop
```

Platform bundles:

```bash
pnpm run bundle:windows
pnpm run bundle:macos
pnpm run bundle:linux
```

## Windows Packaging

```bash
pnpm run bundle:windows
pnpm run bundle:windows:nsis
pnpm run bundle:windows:msi
```

## macOS Packaging

```bash
pnpm run bundle:macos
pnpm run bundle:macos:app
pnpm run bundle:macos:dmg
```

## Linux Packaging

```bash
pnpm run bundle:linux
pnpm run bundle:ubuntu
pnpm run bundle:ubuntu:deb
pnpm run bundle:ubuntu:appimage
```

## Gitee Release Steps

1. Push the release branch and tag to Gitee.
2. Create the matching Gitee Release entry.
3. Upload desktop bundles and checksum files as release assets.
4. Paste release notes derived from `CHANGELOG.md` and `CHANGELOG.zh-CN.md`.
5. Verify the root README, roadmap, and support docs still point at valid release resources.

## Assets to Publish

- Source code snapshot
- Windows installer packages
- macOS bundles when available
- Linux packages when available
- Checksums and release notes
