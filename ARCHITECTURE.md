# Architecture

## Overview

MShellX uses a split frontend/backend desktop architecture:

- Frontend: Next.js App Router + React UI
- Native host: Tauri 2
- Native services: Rust runtime in `src-tauri`

```mermaid
flowchart LR
  UI["Next.js App Router\nsrc/app -> src/views -> src/components"]
  Hooks["Hooks + Stores\nsrc/hooks + src/stores"]
  Services["Frontend service boundary\nsrc/services"]
  Bridge["Tauri commands + loopback realtime"]
  Runtime["Rust application services\nsrc-tauri/src/application + src/core"]
  Protocols["SSH / SFTP / Monitoring / Scheduler / RDP / VNC"]

  UI --> Hooks --> Services --> Bridge --> Runtime --> Protocols
```

## Frontend Layers

- `src/app`
  Thin route entrypoints only. Each route mounts a screen from `src/views`.
- `src/views`
  Screen-level compositions such as home, workspace, connections, tasks, scripts, and settings.
- `src/components`
  Reusable UI and domain widgets.
- `src/hooks`
  Behavioral glue for workspace runtime, SFTP, scheduler, desktop viewer, and config-driven UI.
- `src/stores`
  Zustand stores for config, workspace state, assistant state, and transfer state.
- `src/services`
  Frontend service adapters for Tauri commands, browser storage, and websocket clients.

## Native Runtime

- `src-tauri/src/api/tauri`
  Tauri command entrypoints
- `src-tauri/src/application`
  Application service layer
- `src-tauri/src/core`
  Runtime session registry and shared runtime traits
- `src-tauri/src/services`
  Protocol implementations such as SSH, VNC, RDP, scheduler, monitoring, and logging
- `src-tauri/src/protocols/shared/sftp`
  Shared SFTP operations, progress reporting, retry handling, and queueing

## Main Functional Subsystems

### Connections

- Tree-based connection storage
- Folder and configuration editing
- Multiple protocols with protocol-specific forms
- Recent history

### Workspace

- Terminal tabs and desktop tabs
- File panel with remote directory tree and file list
- Script panel, transfer panel, command history, and port forwarding
- Monitoring cards and dialogs

### Tasks and Scripts

- Script records and task records are currently usable
- Tasks support connection binding, cron schedule, and conditional script steps
- Scripts are still persisted through a browser-storage based adapter and need backend migration

### Desktop Protocols

- RDP and VNC runtime wiring exists
- Viewer control, clipboard, refresh, resize, bandwidth, and performance snapshot features are present

## Intentional vs Non-Intentional Duplication

Intentional layering that should remain:

- `src/app` route wrappers delegating to `src/views`
- `src/views` composing domain pages from `src/components`
- `src/services/api` acting as a frontend boundary over Tauri commands

Areas that should continue to be reduced:

- Oversized screen/controller files
- Repeated state orchestration in large workspace modules
- Feature placeholders and stub persistence layers

## Current Cleanup Direction

- Remove internal-only planning documents from the repository root/docs surface
- Keep public-facing release/development docs at the repository root
- Continue decomposing oversized files by responsibility instead of cosmetic splitting
