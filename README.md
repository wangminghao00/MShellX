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
- [Platform Support](#platform-support)
- [Practical Comparison](#practical-comparison)
- [Screenshots](#screenshots)
- [Current Status](#current-status)
- [Quick Start](#quick-start)
- [Documentation](#documentation)

## Highlights

### Unified Remote Workspace
- Connection management for SSH, MOSH, Telnet, Rlogin, Serial, RDP, and VNC profiles
- Tabbed workspace for terminal sessions and desktop sessions
- Connection tree, recent history, quick entry flows, and detached window support

### Terminal And File Operations
- xterm.js-based terminal rendering
- Remote file panel for SSH-capable sessions
- Inline remote editor, upload/download actions, transfer records, and command history

### Desktop And Monitoring
- Desktop session surface for RDP / VNC-related workflows
- System information, process inspection, network trends, and port forwarding tools
- Performance-related settings for FPS, quality, and low-performance mode

### Scripts, Tasks, And Settings
- Script management page
- Task scheduler page
- Settings pages for system, theme, terminal, monitor, AI, and help

### AI Assistant
- Global floating entry and assistant panel
- Runtime-controlled assistant settings and tool scopes
- Still evolving, but already integrated into the main app shell

---

## Platform Support

| Platform | Current Status |
| --- | --- |
| Windows | Primary desktop target in the current repo |
| macOS | Build commands are prepared |
| Linux | Bundle commands are prepared |

This is a development-stage project. Windows is the most explicit target in the current scripts and packaging flow.

---

## Practical Comparison

The table below is intentionally conservative:

- `MShellX` is described from the current repository state
- `FinalShell` is described from its public site overview
- `Xshell` is described from NetSarang public documentation
- `MShellX` size and idle-memory figures come from local Windows build artifacts and one idle launch measurement on 2026-03-22
- `FinalShell` / `Xshell` are only given size or idle-memory figures when their official public sources expose them
- The idle-memory row is **not** a same-machine benchmark and should not be read as a strict head-to-head lab test

| Item | MShellX | FinalShell | Xshell |
| --- | --- | --- | --- |
| Product positioning | Cross-platform desktop remote workspace in active development | SSH-oriented server management client | Mature Windows terminal emulator / remote session client |
| Publicly visible protocol surface | SSH, MOSH, Telnet, Rlogin, Serial, RDP, VNC in the current codebase | Public site mainly highlights SSH and SFTP; also positions itself around server management and monitoring | Official docs list SSH, SFTP, Telnet, Rlogin, Serial and related terminal workflows |
| Terminal workflow | Yes | Yes | Yes |
| Remote file transfer | Yes, SSH-oriented file panel and transfer flow | Yes, built-in SFTP is a core feature | Yes, SFTP / file transfer ecosystem is officially documented |
| Desktop session surface | Yes, RDP / VNC-related pages and runtime integration exist in this repo | Public site does not primarily position it as a desktop-session workspace | Not a desktop-workspace product in the same sense |
| Monitoring / process view | Yes, built into workspace and settings | Public site explicitly promotes server monitoring | Mostly terminal/session tooling rather than integrated monitoring dashboard |
| Scripts / tasks pages | Yes | Not a primary public positioning point | Not a primary public positioning point |
| AI assistant entry | Yes, present but still evolving | Not publicly positioned as a core feature | Not publicly positioned as a core feature |
| Multi-window / detached flow | Yes, current repo includes detached workspace / desktop flows | Public site highlights tabbed session management | Strong session/window management is part of the official positioning |
| Platform support | Windows focused, macOS/Linux commands prepared | Windows / macOS / Linux highlighted on public site | Windows-focused official product line |
| Windows package size | Local measurement: `NSIS` installer about `6.80 MiB`, `MSI` installer about `9.43 MiB`; `release exe` about `24.73 MiB` | Official download entry is public, but no standardized installer size is shown | Official download entry is public, but no standardized installer size is shown |
| Idle memory | Local idle launch after 10 seconds: `Working Set` about `40.58 MiB`; `Private Memory` about `143.54 MiB` | No standardized idle-memory figure is publicly exposed on the official site | No standardized idle-memory figure is publicly exposed on the official site; the datasheet only lists system requirements of `RAM 512 MB / HDD 50 MB` |
| Measurement note | This repo does not maintain a continuously updated benchmark suite; this row adds a single locally reproducible data point | Public site content is feature-oriented and does not publish a unified size / idle-memory methodology | The official datasheet provides system requirements, not real runtime footprint |

Reference links:

- FinalShell public overview: https://finalshell.com.cn/
- Xshell download page: https://www.xshell.com/zh/xshell-download/
- Xshell datasheet: https://www.xshell.com/docs/xshell8_datasheet.pdf
- Xshell public features: https://www.xshell.com/zh/xshell-all-features/
- Xshell protocol support note: https://netsarang.atlassian.net/wiki/spaces/ENSUP/pages/31588629/What%2Bprotocols%2Bdoes%2BXshell%2Bsupport

If you want a stricter package-size / idle-memory / startup-time comparison, the honest next step is still to run the three tools on the same machine with the same connection scenario and publish a reproducible benchmark separately.

---

## Screenshots

| Home | Workspace |
| --- | --- |
| ![MShellX home page](./docs/screenshots/home.png) | ![MShellX workspace](./docs/screenshots/workspace.png) |
| Connections | File Panel |
| ![MShellX connections manager](./docs/screenshots/connections.png) | ![MShellX workspace file panel](./docs/screenshots/workspace-file.png) |
| Desktop Session | Scripts |
| ![MShellX desktop session](./docs/screenshots/desktop-session.png) | ![MShellX scripts page](./docs/screenshots/scripts.png) |
| Tasks | Settings |
| ![MShellX tasks page](./docs/screenshots/task.png) | ![MShellX system settings](./docs/screenshots/settings-system.png) |

---

## Current Status

MShellX is already usable as a development-stage desktop client, but it is not presented here as a fully polished production product.

More realistic status summary:

- Core page structure is in place
- Terminal, connection, settings, script, task, and monitoring surfaces already exist
- Desktop session support is integrated, but still under active UX and runtime refinement
- AI assistant capabilities are present, but still evolving
- Some modules are still being cleaned up, localized, and stabilized

---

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
pnpm build
```

Useful repository commands:

```bash
pnpm lint
pnpm check:i18n
pnpm check:arch
pnpm check:lines
pnpm build:web
pnpm build:desktop
```

---

## Documentation

- [User Guide](./docs/guide.md)
- [Shortcuts](./docs/shortcuts.md)
- [FAQ](./docs/faq.md)
- [Troubleshooting](./docs/troubleshooting.md)

---

## Repository Layout

- `src/app`: route entrypoints
- `src/views`: page-level screen composition
- `src/components`: reusable UI and domain components
- `src/hooks`: runtime and page behavior
- `src/services`: frontend service adapters
- `src-tauri`: Tauri shell and Rust backend
- `docs`: repository documentation and screenshots

---

## Contributing

Issues and pull requests are welcome.

Primary collaboration links:

- Repository: https://gitee.com/ming-hao-wang1/msell-x
- Issues: https://gitee.com/ming-hao-wang1/msell-x/issues

---

## License

This project is licensed under the MIT License. See [LICENSE](./LICENSE).
