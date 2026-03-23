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
- Related capabilities are in development

---

## Platform Support

| Platform | Current Status |
| --- | --- |
| Windows | Primary desktop target |
| macOS | In development |
| Linux | In development |

Windows is the current primary target. macOS and Linux are in development.

---

## Practical Comparison

The table below is intentionally conservative:

- `MShellX` is described from the current repository state and local measurements
- `FinalShell` and `Xshell` were not installed or measured in the current environment
- `MShellX` size and idle-memory figures come from local Windows build artifacts and one idle launch measurement on 2026-03-22
- Third-party entries are marked `Untested` when we do not have a direct local test result or a clear source-backed value
- The idle-memory row is **not** a same-machine benchmark

| Item | MShellX | FinalShell | Xshell |
| --- | --- | --- | --- |
| Product positioning | Cross-platform remote workspace in development | Untested | Untested |
| Protocol support | SSH, MOSH, Telnet, Rlogin, Serial, RDP, VNC | Untested | Official docs confirm SSH, SFTP, Telnet, Rlogin, Serial |
| Terminal workflow | Yes | Untested | Untested |
| Remote file transfer | Yes | Untested | Untested |
| Desktop session surface | Yes | Untested | Untested |
| Monitoring / process view | Yes | Untested | Untested |
| Scripts / tasks pages | Yes | Untested | Untested |
| AI assistant entry | In development | Untested | Untested |
| Multi-window / detached flow | Yes | Untested | Untested |
| Platform support | Windows; macOS / Linux in development | Untested | Official docs confirm Windows |
| Windows package size | Local measurement: `NSIS` installer about `6.80 MiB`, `MSI` installer about `9.43 MiB`; `release exe` about `24.73 MiB` | Untested | Untested |
| Idle memory | Local idle launch after 10 seconds: `Working Set` about `40.58 MiB`; `Private Memory` about `143.54 MiB` | Untested | Untested |
| Measurement note | This row adds one locally reproducible data point | Not installed or measured in the current environment | Not installed or measured in the current environment |

Reference links:

- FinalShell public overview: https://finalshell.com.cn/
- Xshell download page: https://www.xshell.com/zh/xshell-download/
- Xshell datasheet: https://www.xshell.com/docs/xshell8_datasheet.pdf
- Xshell public features: https://www.xshell.com/zh/xshell-all-features/
- Xshell protocol support note: https://netsarang.atlassian.net/wiki/spaces/ENSUP/pages/31588629/What%2Bprotocols%2Bdoes%2BXshell%2Bsupport

This table is not a strict same-machine benchmark across the three tools.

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

MShellX is currently in development.

- Core page structure is in place
- Terminal, connection, settings, script, task, and monitoring surfaces already exist
- Desktop session support is integrated
- AI assistant is integrated into the app shell and related capabilities are in development
- Documentation, i18n, theme, and stability work are in development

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

The frontend runs on Vite and React Router in the current repository state.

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

If the current shell cannot find `node` or `pnpm`, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\check-frontend-toolchain.ps1
```

Performance measurement notes:

- Prefer `release` builds or packaged builds when measuring home-page memory and GPU usage
- `dev` mode numbers are only suitable for relative debugging, not product-level conclusions
- You can sample the idle home-page memory locally with:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\measure-home-memory.ps1
```

---

## Documentation

- [User Guide](./docs/guide.md)
- [Shortcuts](./docs/shortcuts.md)
- [FAQ](./docs/faq.md)
- [Troubleshooting](./docs/troubleshooting.md)

---

## Repository Layout

- `src/app`: Vite app entry, router, and shell frame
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
