# MShellX

MShellX is a cross-platform desktop client for remote operations, built with Next.js and Tauri.

It combines terminal access, desktop protocols, SFTP file management, scheduled tasks, reusable scripts, monitoring, and an AI assistant into a single native application.

## Highlights

- Connection management for SSH, MOSH, Telnet, Rlogin, Serial, RDP, and VNC
- Workspace tabs for terminal sessions and desktop sessions
- Built-in SFTP browser for remote file operations
- Script library and task scheduler
- System monitoring, process inspection, and port forwarding
- Theme, terminal, AI, and runtime settings
- Gitee-first open source repository structure and release workflow

## Platform Support

- Windows: first-class support, installer and bundle scripts included
- macOS: build pipeline prepared through Tauri bundle commands
- Linux: bundle commands prepared for AppImage, deb, and rpm targets

## Screenshots

### Home

![MShellX home page](./docs/screenshots/home.png)

### Workspace

![MShellX workspace](./docs/screenshots/workspace.png)

### Connections

![MShellX connections manager](./docs/screenshots/connections.png)

### SFTP File Panel

![MShellX workspace file panel](./docs/screenshots/workspace-files.png)

### Desktop Session

![MShellX desktop session](./docs/screenshots/desktop-session.png)

### Scripts

![MShellX scripts manager](./docs/screenshots/scripts.png)

### Tasks

![MShellX task scheduler](./docs/screenshots/tasks.png)

### Settings

![MShellX system settings](./docs/screenshots/settings-system.png)

## Quick Start

```bash
pnpm install
pnpm run dev
```

Useful commands:

```bash
pnpm run lint
pnpm run check:arch
pnpm run check:i18n
pnpm run check:lines
pnpm run build:web
pnpm run build:desktop
```

## Documentation

- [Architecture](./ARCHITECTURE.md)
- [Development](./DEVELOPMENT.md)
- [Release](./RELEASE.md)
- [Roadmap](./ROADMAP.md)
- [Changelog](./CHANGELOG.md)
- [Contributing](./CONTRIBUTING.md)
- [Support](./SUPPORT.md)
- [Security](./SECURITY.md)
- [Code of Conduct](./CODE_OF_CONDUCT.md)

Chinese documentation:

- [简体中文 README](./README.zh-CN.md)

Gitee collaboration resources:

- [Bug report template](./.gitee/ISSUE_TEMPLATE/bug_report.md)
- [Feature request template](./.gitee/ISSUE_TEMPLATE/feature_request.md)
- [Pull request template](./.gitee/PULL_REQUEST_TEMPLATE.md)

## Current Status

MShellX is usable as a desktop operations client today, but some modules are still evolving.

Known areas still in iteration:

- Real backend persistence for scripts instead of browser-storage fallback
- Cloud sync provider implementation
- Full update delivery pipeline from settings UI
- More complete task-level SFTP transfer orchestration
- Additional codebase modularization for several large files

See [ROADMAP.md](./ROADMAP.md) for the detailed backlog.

## Repository Layout

- `src/app`: route entrypoints
- `src/views`: screen-level compositions
- `src/components`: reusable UI and domain components
- `src/hooks`: frontend behavior and runtime integration
- `src/services`: frontend service adapters
- `src-tauri`: native runtime, protocol services, commands, and packaging

## License

This project is licensed under the MIT License. See [LICENSE](./LICENSE).

## Contributing

Gitee is the primary collaboration platform for the first public release.

Please read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening issues or pull requests.
