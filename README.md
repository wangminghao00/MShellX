<div align="center">

<h1>MShellX</h1>

<img src="./src-tauri/branding/mshellx-icon-source-1024.png" alt="MShellX" width="144" />

<p><strong>Modern cross-platform remote workspace</strong></p>

<p>Terminal · file transfer · desktop session · monitoring</p>

[中文](./README.zh-CN.md) · [Gitee](https://gitee.com/ming-hao-wang1/msell-x)

</div>

---

## Quick Navigation

- [Highlights](#highlights)
- [Platform Status](#platform-status)
- [Screenshots](#screenshots)
- [Desktop Verification](#desktop-verification)
- [Quick Start](#quick-start)
- [Documentation](#documentation)

## Highlights

### Unified Remote Workspace
- Connection management for SSH, MOSH, Telnet, Rlogin, Serial, RDP, and VNC profiles
- Tabbed workspace for terminal sessions and desktop sessions
- Detached window flows for workspace and desktop sessions

### Terminal, Files, Desktop, Monitoring
- xterm.js terminal surface
- SSH-backed remote file panel with upload, download, and inline edit
- RDP / VNC desktop session surface
- System info, process inspection, network trend, and port forwarding tools

### Desktop Runtime
- Next.js frontend + Tauri 2 desktop shell + Rust backend
- Local daemon, runtime session registry, WebSocket realtime channel
- Host-aware desktop capabilities for tray, custom title bar, native file drop, and runtime fallbacks

## Platform Status

Current repository status:

| Platform | Packaging status | Runtime status | Notes |
| --- | --- | --- | --- |
| Windows | Ready | Validated locally | Debug/release build and Windows bundle commands have been run locally |
| macOS | Ready for CI | CI baseline | Build and bundle verification is available in CI |
| Linux | Ready for CI | CI baseline | AppImage / deb flow is wired; distro-level validation still needed |

Important scope note:

- The repository now supports cross-platform desktop build and bundle verification.
- This does **not** mean every remote protocol behaves identically on every host OS.
- In particular, RDP CredSSP / NLA is still host-capability sensitive, and macOS / Linux distribution signing is not finished.

## Screenshots

| Home | Workspace |
| --- | --- |
| ![MShellX home](./docs/screenshots/home.png) | ![MShellX workspace](./docs/screenshots/workspace.png) |
| Connections | File Panel |
| ![MShellX connections](./docs/screenshots/connections.png) | ![MShellX file panel](./docs/screenshots/workspace-file.png) |
| Desktop Session | Scripts |
| ![MShellX desktop session](./docs/screenshots/desktop-session.png) | ![MShellX scripts](./docs/screenshots/scripts.png) |
| Tasks | Settings |
| ![MShellX tasks](./docs/screenshots/task.png) | ![MShellX settings](./docs/screenshots/settings-system.png) |

## Desktop Verification

Useful local commands:

```bash
pnpm build:web
pnpm build:desktop:debug
pnpm build:desktop
```

Windows-specific commands:

```powershell
pnpm build:windows:preflight
pnpm build:windows:release
```

What these commands do:

- `build:web`: compile the Next.js frontend
- `build:desktop:debug`: compile a debug desktop binary without bundles (CI-style)
- `build:desktop`: compile desktop release artifacts for current host
- `build:windows:*`: run Windows preflight checks and NSIS/MSI bundle commands

CI workflows:

- `Desktop Build`
- `Desktop Release`
- `Desktop Bundles`
- `Windows Release`

## Quick Start

### 1. Prerequisites

You will need:

- Node.js
- pnpm
- Rust toolchain
- Tauri prerequisites for your platform

### 2. Install

```bash
git clone https://gitee.com/ming-hao-wang1/msell-x.git
cd msell-x
pnpm install
```

### 3. Development

```bash
pnpm dev
```

Web-only development:

```bash
pnpm dev:web
```

### 4. Build And Checks

```bash
pnpm check:quality
pnpm build:desktop:debug
```

Useful repository commands:

```bash
pnpm lint
pnpm check:i18n
pnpm check:arch
pnpm check:lines
pnpm build:web
pnpm build:desktop:debug
pnpm build:desktop
pnpm build:windows:preflight
pnpm build:windows:release
```

## Documentation

- [User Guide](./docs/guide.md)
- [Platform Support Notes](./docs/platform-support.md)
- [Troubleshooting](./docs/troubleshooting.md)
- [Release Checklist](./docs/release-checklist.md)
- [Shortcuts](./docs/shortcuts.md)
- [FAQ](./docs/faq.md)

## Repository Layout

- `src/app`: route entrypoints
- `src/views`: page-level screen composition
- `src/components`: reusable UI and domain components
- `src/hooks`: runtime and page behavior
- `src/services`: frontend service adapters
- `src-tauri`: Tauri shell and Rust backend
- `docs`: project documentation and screenshots

## Contributing

Issues and pull requests are welcome.

Primary collaboration links:

- Repository: https://gitee.com/ming-hao-wang1/msell-x
- Issues: https://gitee.com/ming-hao-wang1/msell-x/issues

## License

This project is licensed under the MIT License. See [LICENSE](./LICENSE).
