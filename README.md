# MShellX

<div align="center">

![MShellX](./src-tauri/branding/mshellx-icon-source.svg)

**Modern cross-platform remote workspace · terminal · file transfer · desktop session · monitoring**

[中文](./README.zh-CN.md) · [Gitee](https://gitee.com/ming-hao-wang1/msell-x)

</div>

---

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
- The memory row is **not** a same-machine benchmark and should not be read as a lab performance test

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
| Memory note | No official benchmark is maintained in this repo yet | Public site does not provide a standardized runtime memory benchmark | Official site exposes system requirements, but that is not the same as real runtime footprint |

Reference links:

- FinalShell public overview: https://finalshell.com.cn/
- Xshell public features: https://www.xshell.com/zh/xshell-all-features/
- Xshell protocol support note: https://netsarang.atlassian.net/wiki/spaces/ENSUP/pages/31588629/What%2Bprotocols%2Bdoes%2BXshell%2Bsupport

If you want a stricter memory / startup-time comparison, the honest next step is to run the three tools on the same machine with the same connection scenario and publish a reproducible benchmark separately.

---

## Screenshots

### Home
![MShellX home page](./docs/screenshots/home.png)

### Workspace
![MShellX workspace](./docs/screenshots/workspace.png)

### Connections
![MShellX connections manager](./docs/screenshots/connections.png)

### File Panel
![MShellX workspace file panel](./docs/screenshots/workspace-file.png)

### Desktop Session
![MShellX desktop session](./docs/screenshots/desktop-session.png)

### Scripts
![MShellX scripts page](./docs/screenshots/scripts.png)

### Tasks
![MShellX tasks page](./docs/screenshots/task.png)

### Settings
![MShellX system settings](./docs/screenshots/settings-system.png)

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

### Prerequisites

You will need:

- Node.js
- pnpm
- Rust toolchain
- Tauri prerequisites for your platform

### Install

```bash
git clone https://gitee.com/ming-hao-wang1/msell-x.git
cd msell-x
pnpm install
```

### Development

```bash
pnpm dev
```

Web-only development:

```bash
pnpm dev:web
```

### Build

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
