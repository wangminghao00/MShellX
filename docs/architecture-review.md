# MShellX 架构深度分析与改造计划

更新时间：2026-03-23  
仓库快照：`MShellX` 主仓库代码快照（GitHub 为主仓库，Gitee 为镜像）

> 说明（2026-04-10）：本文是历史评审文档。当前主干已切换到 direct-connect 模型（`tauriInvoke -> Tauri Command -> AppContext -> ApplicationService`），并采用单进程多窗口与进程内窗口标识注册。下文若出现 daemon/proxy 叙述，均仅表示历史设计背景，不代表当前实现。

## 1. 结论摘要

MShellX 已经不是一个“前端套壳 Tauri”的简单桌面项目，而是一个具备运行时会话注册中心、原生 WebSocket 实时通道、SQLite 持久化、RDP/VNC/SSH 多协议接入能力的桌面远程工作台。整体方向是对的，分层也有明确意图：

- 前端负责页面、交互、状态与视图编排。
- Tauri 命令层负责参数校验、本地窗口能力、错误本地化与桥接。
- 后端 ApplicationService 层负责长生命周期会话、协议客户端、监控采样、调度与数据库。

但当前项目已经进入“功能比边界更快增长”的阶段，几个关键风险已经出现：

1. secrets 当前使用固定种子派生主密钥，既不能提供真正的本地安全，也和“类似 FinalShell / Xshell、支持相互导入、默认导出密码”的产品目标不一致。
2. 前端和后端都出现超大文件，核心运行时逻辑过度集中，后续维护成本会快速上升。
3. 自带架构检查已经报出跨层依赖违规，说明分层规范正在被业务压力侵蚀。
4. 脚本、任务、连接、设置与 AI 运行时数据已经逐步收敛到后端真源，但前端与后端的契约治理、可观测性和测试还需要继续补强。
5. AI 助手已经从前端本地规则壳层切到 daemon 内运行时，后续重点不再是“是否接模型”，而是高可用、执行边界与回放恢复的工程收口。

结论很明确：这个项目值得继续沿当前方向演进，但现在最需要的不是再叠功能，而是做一次“安全 + 边界 + 拆分 + 规范化”的工程整顿。

---

## 2. 技术栈概览

| 层次 | 主要技术 | 作用 |
| --- | --- | --- |
| 前端 UI | Next.js 16、React 19、TypeScript、Tailwind CSS 4、Framer Motion、Radix UI | 页面结构、交互、主题系统、动画与组件基础设施 |
| 状态管理 | Zustand | 配置、工作区、AI 窗口临时态、传输等客户端状态 |
| 终端/桌面视图 | xterm.js、自定义桌面视图组件、VNC/RDP 页面层 | 终端渲染与桌面会话展示 |
| 桌面壳层 | Tauri 2 | WebView、窗口能力、命令桥接、打包分发 |
| Rust 后端 | Tokio、rusqlite、sysinfo、tokio-tungstenite、tokio-cron-scheduler | 会话调度、数据库、监控、WebSocket、任务计划 |
| 协议能力 | russh、russh-sftp、ironrdp、自研 VNC 栈、serialport | SSH/SFTP、RDP、VNC、串口等协议支持 |
| 数据存储 | SQLite（bundled）为主，本地文件用于脚本资产，浏览器存储仅作过渡缓存 | 连接配置、任务、传输状态、设置、AI provider/route/knowledge/chat/agent 数据，以及本地脚本文件 |
| 安全 | XChaCha20Poly1305、SSH known hosts、VNC trust store/custom CA | 密钥存储、主机信任、证书信任 |
| 工程约束 | ESLint、`check-architecture.mjs`、`check-file-lines.mjs` | 分层约束与文件规模约束 |

---

## 3. 高层架构

```text
React / Next 页面
  -> hooks / stores / services
  -> tauriInvoke()
  -> Tauri command API
  -> AppContext proxy service
  -> 本地 daemon RPC
  -> dispatch_xxx
  -> Application Service
  -> RuntimeSessionRegistry / ConnectionService / SchedulerService / Monitor / VNC/RDP/SSH Client
  -> SQLite / 本地文件 / 协议网络连接

实时数据旁路：
React hooks
  -> realtime_get_config
  -> native loopback WebSocket
  -> WebSocketService slot subscription
  -> terminal / monitor / session status push
  -> 前端组件增量刷新

桌面会话旁路：
前端桌面组件
  -> Tauri attach_desktop_viewer
  -> daemon viewer stream
  -> frame/control channel
  -> RDP/VNC runtime
```

### 架构特点

- Tauri 命令层并不直接承载业务，而是作为 GUI 壳层与本地 daemon 之间的桥。
- daemon 持有真正的长生命周期状态，适合多窗口、多会话、任务恢复、传输恢复。
- 实时数据没有走高频 Tauri invoke，而是走本地回环 WebSocket，自定义 slot 订阅协议避免无差别广播。
- RDP/VNC 与 SSH/SFTP 并不是平铺实现，而是汇总进统一的 `RuntimeSessionRegistry` 进行能力抽象。

---

## 4. 目录结构与模块职责

| 目录 | 主要职责 | 关键入口 / 维护点 |
| --- | --- | --- |
| `src/app` | Next 路由入口与全局布局 | `layout.tsx`、各页面 `page.tsx` |
| `src/views` | 页面级 screen 组合 | `layout/app-route-shell.tsx`、`workspace/*`、`settings/*` |
| `src/components` | 可复用 UI 与领域组件 | `workspace/*`、`terminal/*`、`connections/*`、`ai/*` |
| `src/hooks` | 页面行为、运行时桥接、实时订阅 | `workspace/*`、`runtime/*`、`terminal/*`、`ai/*` |
| `src/services/api` | 前端到 Tauri 的 API 封装 | `connections.ts`、`runtime-sessions.ts`、`remote-fs.ts` 等 |
| `src/services/client` | Tauri invoke 与原生 WebSocket 客户端 | `tauri-client.ts`、`app-websocket-client.ts` |
| `src/stores` | Zustand 客户端状态容器 | `config`、`workspace`、`assistant` |
| `src/models` | DTO、类型、协议能力、配置规范化 | `config`、`runtime`、`workspace`、`connections` |
| `src/i18n` | 前端多语言资源、locale 解析与消息装配 | `messages.ts`、`locales/*`、`locale-overrides.ts` |
| `src-tauri/src/api/tauri` | Tauri 命令入口与参数校验 | `mod.rs` 统一注册，按领域拆分 |
| `src-tauri/src/bootstrap` | Tauri GUI 壳层上下文与 proxy | `app_context.rs`、`proxy/*` |
| `src-tauri/src/daemon` | 本地 daemon、RPC、viewer attach、窗口 lease | `server.rs`、`client.rs`、`dispatch.rs` |
| `src-tauri/src/application` | 面向用例的应用服务层 | `runtime_sessions.rs`、`remote_fs.rs`、`scheduler.rs` |
| `src-tauri/src/services` | 更底层业务服务与协议客户端 | `connections/service.rs`、`ssh/*`、`vnc/*`、`scheduler/*` |
| `src-tauri/src/infrastructure` | WebSocket、监控、日志、连接仓储 | `realtime/service.rs`、`monitoring/*` |
| `src-tauri/src/db` | SQLite 初始化、迁移、路径解析 | `mod.rs`、`migrate.rs`、`path.rs` |
| `docs` | 文档与截图 | 本文档、用户文档、快捷键、FAQ |

### 核心维护点

- 前端主壳：`src/views/layout/app-route-shell.tsx`
- 工作区主流程：`src/views/workspace/workspace-page-content.tsx`
- 工作区会话编排：`src/hooks/workspace/use-workspace-terminals.ts`
- 统一调用入口：`src/services/client/tauri-client.ts`
- 实时通道：`src/services/client/app-websocket-client.ts`
- Tauri 命令注册：`src-tauri/src/api/tauri/mod.rs`
- Tauri GUI 上下文：`src-tauri/src/bootstrap/app_context.rs`
- daemon 入口：`src-tauri/src/daemon/server.rs`
- 会话总调度：`src-tauri/src/application/runtime_sessions.rs`
- 实时 WebSocket 服务：`src-tauri/src/infrastructure/realtime/service.rs`
- 连接与密钥持久化：`src-tauri/src/services/connections/service.rs`
- 前端多语言装配：`src/i18n/locale-overrides.ts`
- 数据库模式：`sqlite-schema.sql`

---

## 5. 核心功能与业务流程

### 5.1 连接配置与持久化

主链路：

1. 前端连接编辑器产生 `ConnectionConfigDraft`。
2. `src/services/api/connections.ts` 将草稿转成更稳定的 `ConnectionProfile` 结构。
3. Tauri 命令层转交 daemon。
4. `ConnectionService` 将 profile 映射到 SQLite 多张表，并将密码、私钥、代理密码、relay token 写入 `secrets_store`。
5. 读取连接配置时，再把 secrets 反解并补回 runtime config。

优点：

- 配置模型已经从“单表大杂烩”演进到 profile/policy/extension 风格。
- secrets 与普通配置字段已经做了结构分离。

风险：

- profile 和 runtime config 之间仍然存在双向映射成本。
- 前端 DTO 与 Rust DTO 需要长期保持一致，目前缺少显式契约测试。

当前确定的代码改造方案：

1. 存储行为
- 本地 `secrets_store` 改为 `plaintext` 作为默认写入格式。
- 新版本不再读取、不再迁移 `xchacha20poly1305`。
- 连接导出保持当前语义，默认包含密码、私钥、代理密码、relay token。
- 这次改造按破坏性升级处理：旧本地数据库不做兼容，升级前必须先用旧版本导出连接数据，再在新版本重新导入。

2. 代码改造点
- `src-tauri/src/security/secrets.rs`
  - 删除固定主密钥、历史密文解密、历史常量与相关废弃代码。
  - `encrypt_secret()` 默认返回 `plaintext` 算法。
  - `decrypt_secret()` 只保留 `plaintext`。
- `src-tauri/src/db/migrate.rs`
  - 删除 `secrets_store` 的历史加密迁移逻辑。
  - 启动时如果发现 `secrets_store.algorithm != 'plaintext'`，直接报错并提示“请先使用旧版本导出后再升级”。
- `src-tauri/src/services/connections/service.rs`
  - 保持 `export()` 导出 hydrate 后的 secrets，不做默认脱敏。
  - 导入逻辑只面向导出文件，不对旧数据库做兼容处理。
- `src/views/connections/connections-screen.tsx`
  - 导出提示文案明确说明“默认导出密码和密钥”。

3. 本轮明确不做的事情
- 不接 OS 级 secret store。
- 不新增“导出口令加密”。
- 不改变现有导入导出 JSON 主结构。
- 不保留旧加密算法的读写兼容代码。

4. 验收标准
- 新创建或更新连接后，`secrets_store.algorithm` 写入为 `plaintext`。
- 新版本代码里不再存在固定主密钥与 `xchacha20poly1305` 解密路径。
- 旧数据库在新版本上不会被静默兼容；发现旧算法时必须明确报错。
- 导出的连接数据默认包含密码字段，导入后可直接使用。
- 使用旧版本导出的连接文件可以在新版本中直接导入。

### 5.2 终端会话

主链路：

1. 用户在工作区点击连接。
2. `use-workspace-terminals.ts` 决定复用标签、替换 launcher 还是创建新 tab。
3. 对 SSH 型协议，优先走 `useSSH()` 或 `openTerminalSession()`。
4. Rust `runtime_sessions_open/open_connection` 打开协议客户端并注册到 `RuntimeSessionRegistry`。
5. 前端通过 `appWebSocketClient` 订阅 `active-terminal-view`，只让当前活跃终端接收实时输出。

设计亮点：

- 终端输出走 WebSocket 增量流而不是高频 invoke。
- 当前活跃终端使用“单活 slot”机制，避免所有 tab 同时收流。
- 会话描述符统一抽象为 `RuntimeSessionDescriptor`，前端不需要知道协议实现细节。

### 5.3 桌面会话

主链路：

1. RDP/VNC 连接从 `openRuntimeConnection()` 发起。
2. 后端根据协议创建 RDP/VNC adapter，并注册桌面控制能力。
3. VNC 支持独立窗口启动流程，利用 `workspace_windows_spawn_process` 派生新进程。
4. 桌面 viewer 通过 daemon attach 流式接收 frame/control 事件。

设计亮点：

- 桌面会话没有硬塞进普通终端流，而是独立 viewer channel。
- 多窗口意图系统设计较完整，支持 pending/claimed/committed/aborted 生命周期。

### 5.4 监控与实时数据

主链路：

1. 页面首次调用 `realtime_get_config` 获取回环 WebSocket 地址、token、windowId。
2. 前端 `AppWebSocketClient` 建立本地 WebSocket，并发送 `auth`。
3. `useSystemMonitor` 根据当前 UI 打开情况订阅 `workspace-summary`、`system-info-detail`、`process-manager-detail`。
4. 后端 `WebSocketService` 基于 slot 订阅关系按需采样远程主机并推送。

设计亮点：

- “按 slot 订阅”而不是“无差别推送”是正确的方向。
- 监控 supervisor 会按订阅强度动态控制采样周期。
- 本地监控与远端监控在 UI 层合并成统一趋势视图。

### 5.5 文件传输

主链路：

1. 前端通过 `remote_fs_*` 调用列目录、上传、下载、批量传输。
2. 后端通过 `RuntimeSessionRegistry` 取得远端文件系统能力。
3. 批量上传/下载在应用层做树遍历与任务组织。
4. 传输状态会写入 `transfer_task_state`，并在重启后把运行中任务标记为失败。

设计亮点：

- 传输恢复状态意识已经具备。
- 远端文件系统能力从会话能力上抽象出来，便于后续扩协议。

### 5.6 任务调度

主链路：

1. 前端通过 `scheduler_*` 命令维护任务定义。
2. daemon 中 `SchedulerService` 使用 `tokio-cron-scheduler` 恢复并运行任务。
3. 执行路径通过 `SshEphemeralExecPort` 建立一次性远程执行通道。
4. 任务状态、步骤状态、运行历史写入 SQLite。

当前判断：

- 调度设计是“工程级”的，不只是页面 mock。
- 但执行端显式绑定 SSH 型临时执行口，协议边界和 UI 允许范围需要再做约束。

### 5.7 AI 助手

当前 AI 已经切换为 daemon 内的正式运行时，而不是前端本地规则助手：

- 后端新增独立 `ai` 领域，包含 `ProviderRouter`、`KnowledgeService`、`AgentRuntime`、`ExecutionPolicyService`。
- 模型适配层已经抽象成 provider / route / vector store 三段，支持 OpenAI、Claude、Ollama，以及 Qdrant、Weaviate。
- 聊天、RAG、agent run、tool call、execution policy、provider health 都进入 SQLite 结构化表和本地 WebSocket 事件流。
- 前端 `GlobalAIAssistantPanel` 已改成 daemon 客户端，页面只负责生成 `PageContextSnapshot`、提交问题、展示 token 流、run trace 和 tool log。

结论：

- AI 已不再是“未来接入点”，而是当前架构主干的一部分。
- 后续重点是 provider failover、契约测试、执行审计、取消/恢复和 UI 运维面板继续补强。

### 5.8 Scripts 与 Tasks 的差异

- `tasks` 走 Rust daemon + SQLite + 调度恢复。
- `scripts` 目前走浏览器存储 `scripts-storage`。

这会带来一个明显后果：脚本与任务虽然都是“自动化资产”，但现在并不共享同一套持久化和生命周期模型。

修订后的统一持久化方案：

- SQLite 作为连接、任务、设置与 AI 运行时数据的长期持久化真源。
- `scripts` 改为 Rust 后端管理的本地文件存储，不再走浏览器存储。
- Zustand store 只保留运行时状态与页面缓存，不再作为配置长期存储介质。
- 浏览器 `localStorage` / `persist` 只保留短期 UI cache，后续逐步降级或移除。

---

## 6. IPC 命令与通道约定

### 6.1 Tauri 命令分组

| 命令组 | 作用 |
| --- | --- |
| `connections_*` | 连接树、配置 CRUD、导入导出、最近连接 |
| `runtime_sessions_*` | 打开/关闭/重连运行时会话，启动 VNC CLI |
| `terminal_sessions_*` | 终端打开与快照 |
| `desktop_sessions_*` | 桌面 viewer、输入事件、刷新、性能档位、VNC 证书/CA |
| `remote_exec_*` | 远程命令执行 |
| `remote_fs_*` | 远程文件系统与传输 |
| `port_forwards_*` | 本地/远端端口转发 |
| `monitoring_*` | 本地系统信息、远程进程终止 |
| `scheduler_*` | 任务维护与运行历史 |
| `realtime_*` | 获取原生 WebSocket 配置 |
| `workspace_windows_*` | 多窗口意图、进程派生、启动上下文 |
| `system_*` | 安装目录等系统能力 |

### 6.2 三条典型链路

#### React UI -> Rust 后端

```text
Component / Hook
  -> src/services/api/*.ts
  -> tauriInvoke(command, args)
  -> src-tauri/src/api/tauri/*.rs
  -> AppContext proxy
  -> daemon RPC
  -> application service
```

#### React UI -> 实时流

```text
Hook
  -> realtime_get_config
  -> native loopback WebSocket
  -> subscribe(slotId, sessionId, generation)
  -> WebSocketService
  -> terminal / monitor event
```

#### 桌面 viewer -> frame/control 流

```text
Desktop component
  -> Tauri command attach_viewer
  -> DaemonClient::attach_desktop_viewer
  -> daemon viewer stream
  -> frame/control channel
```

---

## 7. 现有优点与工程实践

### 7.1 方向正确的地方

- **daemon 化思路是对的**：把长生命周期会话从 GUI 进程里抽离，有利于多窗口、恢复、并发与稳定性。
- **运行时能力抽象良好**：`RuntimeSessionRegistry` 把 terminal、desktop、remote_exec、remote_fs、port_forward 等能力统一注册。
- **实时通道设计成熟度高于一般桌面项目**：本地回环 WebSocket + token + slot subscription 的方案兼顾了性能与边界。
- **多窗口支持不是临时 patch**：有窗口 lease、intent 状态机、派生进程上下文，设计比较完整。
- **SQLite 不是只存一张配置表**：连接、任务、传输状态、主机信任、证书信任都进入了统一存储层。
- **存在工程护栏**：仓库已经自带分层检查与文件行数检查，这说明作者有意识地管理技术债。
- **前端页面壳层有性能意识**：`AppRouteShell` 通过 pinned page + LRU mount 机制减少切页重建。

### 7.2 值得保留的设计选择

- 前端的 `services/api` 统一封装 Tauri 命令。
- 后端的 `api -> bootstrap proxy -> daemon dispatch -> application service` 分段清晰。
- 监控和终端流没有滥用 invoke。
- 任务、传输、运行时快照都考虑了恢复语义。

---

## 8. 已确认问题与潜在风险

### P0：最高优先级

#### 1. 当前 secrets 方案定位不清：固定主密钥伪加密与互导目标冲突

证据：

- `src-tauri/src/security/secrets.rs` 中 `resolve_master_key_material()` 直接返回固定常量 `mshellx-portable-secret-key-v1`。

影响：

- 当前加密后的 secrets 理论上可被任意持有代码或已知算法的人离线解密。
- 这更像“混淆”而不是“可信加密”。
- 如果产品目标本身就是“默认导出密码、支持相互导入”，那么这层固定密钥伪加密会制造错误的安全预期。

落地改造：

- 直接把 `src-tauri/src/security/secrets.rs` 改成只保留 `plaintext`。
- 直接删掉 `src-tauri/src/db/migrate.rs` 里针对历史密文的迁移逻辑。
- 保持 `connections_export` 默认导出密码，不做默认脱敏。
- 在连接导出 UI 上明确提示“导出文件包含敏感信息”。
- 旧数据库不做兼容；升级路径固定为“旧版本先导出 -> 新版本再导入”。
- 本轮不引入 OS keychain，也不引入额外导出口令，先把 portability 问题彻底解决。

#### 2. Tauri CSP 关闭

证据：

- `src-tauri/tauri.conf.json` 中 `app.security.csp = null`。

影响：

- 一旦前端出现 XSS 或第三方内容注入，桌面壳层的攻击面会扩大。

建议：

- 尽快恢复最小可用 CSP，并根据实际资源白名单逐步收口。

### P1：高优先级

#### 3. 分层规则已经被破坏

本地执行 `pnpm check:arch` 结果：

- `src/services/client/tauri-client.ts` 从 services 层直接依赖 `@stores/config/use-config-store`
- `src/components/tasks/task-editor-dialog.tsx` 从 components 层直接依赖 `@views/tasks/task-page-labels`

影响：

- 一旦这种越界成为常态，目录分层会退化成“只是文件夹命名”。

建议：

- locale 注入应从调用方、请求上下文或 API client factory 提供，而不是在 services 层直接读 store。
- `task-page-labels` 应下沉到 `models` 或 `components/tasks` 自己的局部模块。

#### 4. 关键文件已经出现明显“巨石化”

本地检查结果：

- `pnpm check:lines` 报出 11 个前端超限文件。
- 后端关键文件也很大：
  - `src-tauri/src/application/runtime_sessions.rs` 约 1399 行
  - `src-tauri/src/infrastructure/realtime/service.rs` 约 1210 行
  - `src-tauri/src/services/connections/service.rs` 约 1030 行

影响：

- 协议适配、错误处理、状态管理、策略选择混在一起，后续变更容易相互污染。

建议：

- 按“命令入口 / 参数规范化 / 业务编排 / 适配器 / DTO 映射 / 恢复逻辑”拆分。

#### 5. 持久化策略不一致

证据：

- `tasks` 使用 Rust + SQLite。
- `scripts` 仍使用浏览器存储。
- `config` 使用 Zustand persist。
- 旧 `AI draft` 已下线，AI 消息、run trace、tool call 与知识同步状态都以后端为真源。

影响：

- 多窗口、多进程、一致性、备份迁移、后续云同步都会变复杂。

落地改造：

- 统一把连接、任务、设置与 AI 运行时数据收敛到 SQLite。
- `scripts` 改成 Rust API + 本地文件目录存储。
- `config` 改成 Rust API + SQLite 表，前端 store 只负责加载、编辑、提交、回填。
- AI 运行配置、线程消息、run/step/tool call 已改成 Rust API + SQLite 结构化存储，不再落在浏览器本地。
- 浏览器侧 `persist` 与 `localStorage` 退化为临时 cache，不再作为真源。

#### 6. 调度器能力边界与协议模型可能不一致

证据：

- `SchedulerService` 通过 `SshEphemeralExecPort` 执行任务。

影响：

- 从实现看，调度器天然偏 SSH 型连接；如果 UI 允许对其他协议创建任务，会出现运行期失败或语义不清。

建议：

- 在模型层显式声明“可调度协议能力”，在 UI 和后端同时校验。

#### 7. daemon + RPC + WebSocket + viewer stream 带来的系统复杂度较高

证据：

- 当前存在 Tauri invoke、daemon RPC、native WebSocket、desktop viewer stream 四条通信路径。

影响：

- 功能上合理，但对契约测试、调试、日志、超时治理的要求明显更高。

建议：

- 给每条通信路径补统一 tracing、错误码和最小集成测试。

### P2：中优先级

#### 8. 前后端契约缺少统一生成或自动校验

表现：

- TypeScript 和 Rust 分别维护大量 DTO。
- 目前主要靠人工保持同构。

建议：

- 至少为高频 DTO 建立 roundtrip 集成测试。
- 后续可考虑 schema 驱动或共享 IDL。

#### 9. 前端多语言结构需要重设计，语言资源已出现大文件集中

表现：

- `src/i18n/locale-overrides.ts` 已经进入前端超长文件名单。
- 前端语言资源同时分散在 `src/i18n/messages.ts`、`src/i18n/locales/*`、`src/i18n/locale-overrides.ts`，领域边界不够清晰。
- `src/i18n/locales/en-US.ts`、`src/i18n/locales/zh-CN.ts`、`src/i18n/locales/zh-TW.ts` 也是单体语言包，当前以单个大对象导出。
- 这几份 locale 文件当前基本是一行大对象，虽然不一定触发行数检查，但本质上仍然是“大文件 + 难维护”。
- 目前更像“全局消息拼装”，而不是“按领域拥有文案”。

影响：

- 文案修改容易集中冲突。
- 页面负责人很难只维护自己领域的翻译资源。
- 后续增加语言或接入翻译平台时，拆分成本会继续抬高。

落地改造：

- 重做前端 i18n 目录结构，按领域拆分消息：
  - `src/i18n/domains/workspace/*`
  - `src/i18n/domains/connections/*`
  - `src/i18n/domains/tasks/*`
  - `src/i18n/domains/settings/*`
  - `src/i18n/domains/common/*`
- 约定一个主语言作为 source of truth，其他语言只做同键跟随。
- `src/i18n/locales/*.ts` 不再维持单体导出，改成按领域聚合导出。
- `locale-overrides.ts` 拆成按领域的 override 文件，不再保留单个超大汇总文件。
- 保留 `check-locale-keys.mjs`，但把校验单位从“整包语言对象”改成“领域命名空间”。
- 前端页面只从所属领域取消息，减少全局 message 聚合耦合。

#### 10. AI 域已经成形，但高可用和执行治理仍需继续加固

表现：

- 当前已经具备 provider router、RAG、agent run、tool call、execution policy、local worker 与 realtime 事件流。

风险：

- 生产级风险主要转到 provider 熔断/fallback、执行取消、契约测试覆盖率和前端运维可视化完整度。

建议：

- 继续沿“高可用 + 审计 + 恢复 + 契约测试”补齐，而不是回到前端规则助手模式。

#### 11. 后端文件体量未纳入现有 line check

表现：

- `check-file-lines.mjs` 默认只检查 `src`。

建议：

- 把 `src-tauri/src` 一并纳入文件规模治理。

---

## 9. 本轮本地检查结果

### 已执行命令

```bash
pnpm check:arch
pnpm check:lines
```

### 结果摘要

- `check:arch` 已通过。
- `check:lines` 已通过。
- 当前文件规模门禁已统一提升为前后端 `800` 行。
- frontend / tauri baseline 当前都为空。

### 当前最值得继续推进的方向

- `scheduler` / `realtime` / `daemon RPC` 的契约测试继续补齐。
- 可观测性继续从 daemon RPC 扩展到 viewer stream、monitor supervisor、scheduler runtime 全链路。
- Windows 首发链路的打包验收脚本与最小验证场景仍待补齐。

---

## 10. 完整改造计划

### 阶段 0：先止血

目标：先处理会影响安全和分层失真的问题。

任务：

- 修改 `src-tauri/src/security/secrets.rs`：
  - 删除旧加密算法与固定主密钥
  - 只保留 `plaintext`
- 修改 `src-tauri/src/db/migrate.rs`：
  - 删除历史 secrets 迁移逻辑
  - 增加 fail-fast 检查，旧库直接报错
- 修改连接导出 UI 文案：
  - 明确默认导出密码和密钥
- 补一份升级说明：
  - 旧版本先导出
  - 新版本再导入
- 恢复并收紧 Tauri CSP。
- 修复现有 2 个架构检查违规。
- 将 `src-tauri/src` 纳入 line check。
- 移除 daemon client 中明显的调试残留与启动噪音输出。

交付物：

- 安全存储改造说明
- 通过的 `check:arch`
- 覆盖前后端的 `check:lines`

### 阶段 1：契约与边界治理

目标：把“现在还能靠记忆维持”的隐式规则，变成显式契约。

任务：

- 梳理所有高频命令 DTO。
- 建立 JS/Rust DTO roundtrip 或最小端到端测试。
- 抽出统一请求上下文，移除 services 层直接访问 store。
- 为调度器、脚本、AI 工具增加能力边界模型。
- 重设计前端 i18n 契约：
  - 确定 source locale
  - 确定领域命名空间
  - 确定前端与 Rust 错误本地化的边界

交付物：

- IPC 契约清单
- DTO 集成测试
- API client context 方案
- i18n 命名空间设计说明

### 阶段 2：拆分巨石文件

目标：降低单文件认知负担，恢复模块内聚性。

建议优先级：

1. `runtime_sessions.rs`
2. `realtime/service.rs`
3. `connections/service.rs`
4. `use-workspace-terminals.ts`
5. `terminal-view.tsx`
6. `workspace-desktop-view.tsx`
7. `src/i18n/locale-overrides.ts`

拆分方向：

- 参数规范化
- 协议请求构建
- 注册与恢复
- 错误映射
- WebSocket 订阅生命周期
- UI 状态编排
- 视图渲染与交互动作分离
- 按领域拆分多语言资源与 override 装配

多语言重构任务：

- 新建按领域组织的前端多语言目录：
  - `src/i18n/domains/common`
  - `src/i18n/domains/workspace`
  - `src/i18n/domains/connections`
  - `src/i18n/domains/tasks`
  - `src/i18n/domains/settings`
- 拆掉单个 `src/i18n/locale-overrides.ts` 超大文件。
- 拆掉 `src/i18n/locales/en-US.ts`、`src/i18n/locales/zh-CN.ts`、`src/i18n/locales/zh-TW.ts` 这类单体语言包。
- `messages.ts` 改成按领域组合，而不是手工维护一个超大对象。
- 页面和组件只依赖自己领域的消息模块。

交付物补充：

- 前端 i18n 新目录结构
- 拆分后的领域语言包
- `src/i18n/locales/*` 单体文件下线说明
- `locale-overrides.ts` 下线说明

### 阶段 3：统一持久化模型

目标：让“连接、任务、设置、AI 运行时数据”统一落到后端真源，同时让脚本改为本地文件存储；前端不再各自持久化。

任务：

- 新增或整理 SQLite 表：
  - `app_config`
  - `ai_provider_profiles` / `ai_routes` / `ai_vector_store_profiles`
  - `ai_knowledge_sources` / `ai_ingestion_jobs` / `ai_knowledge_documents` / `ai_knowledge_chunks`
  - `ai_chat_threads` / `ai_chat_messages` / `ai_agent_runs` / `ai_agent_steps` / `ai_tool_call_records`
  - `ai_execution_policy`
- 保持 `connections`、`tasks`、`transfer_task_state` 继续使用 SQLite。
- 设计本地脚本目录结构：
  - 例如 `scripts/<script-id>/meta.json`
  - 以及脚本内容文件
- 新增 Rust API：
  - `config_get/config_update`
  - `scripts_list/scripts_get/scripts_upsert/scripts_delete`
  - `ai_provider_*` / `ai_route_*` / `ai_source_*` / `ai_chat_*` / `ai_run_*` / `ai_policy_*`
- 改造前端数据流：
  - `use-config-store` 从“浏览器持久化”改成“启动时拉取 SQLite + 修改时提交 SQLite”
  - `scripts-storage` 改成通过 Tauri API 访问本地文件
  - AI 面板改成通过 Tauri API + 本地 WebSocket 访问 daemon AI runtime
- 明确哪些数据属于设备级，哪些属于窗口级，哪些属于会话级。
- 为后续可选能力预留格式位：
  - 脱敏导出
  - 口令保护导出
  - 本机保护模式
- 补充迁移策略和版本升级策略。

交付物：

- 持久化分层图
- SQLite 表设计
- 本地脚本文件目录设计
- Scripts 本地文件化，Config / AI Draft 后端化
- 前端从浏览器持久化切换到 SQLite / 本地文件的迁移说明

### 阶段 4：性能与可观测性

目标：让系统复杂度可观测、可调优，而不是只靠“感觉还行”。

任务：

- 为 daemon RPC、WebSocket、viewer attach、DB 操作增加 tracing。
- 建立终端切换、监控采样、文件传输、桌面帧率的基线指标。
- 针对高频页面引入更细粒度状态切分。

交付物：

- 性能基线文档
- tracing 字段规范
- 关键路径 profiling 结果

### 阶段 5：发布与质量门禁

目标：把工程规范变成稳定交付能力。

任务：

- 将 `lint`、`check:arch`、`check:lines`、关键集成测试纳入 CI。
- 增加 Windows 首发链路的打包验收脚本。
- 对连接、任务、传输、桌面会话做最小验证场景。

交付物：

- CI 流水线
- 质量门禁说明
- 发布验收 checklist

---

## 11. 建议的优先级排序

如果只允许做一轮改造，我建议按下面顺序推进：

1. 落地 secrets 断代改造：删除旧加密路径，只保留 `plaintext`，默认导出密码。
2. 恢复 CSP。
3. 修复架构越界并把后端纳入行数治理。
4. 拆 `runtime_sessions.rs` 与 `realtime/service.rs`。
5. 重做前端多语言结构，拆掉 `src/i18n/locale-overrides.ts` 巨型文件。
6. 把 Config / AI runtime 数据迁到后端真源，并把 Scripts 改为本地文件存储。
7. 为 JS/Rust 契约补自动测试。

---

## 12. 进度看板

| 项目 | 状态 | 说明 |
| --- | --- | --- |
| 架构盘点初稿 | 已完成 | 本文档已建立并持续更新 |
| 安全审计收口 | 已完成（当前方案范围内） | secrets 已切到 `plaintext` 断代方案，CSP 已恢复 |
| 分层违规修复 | 已完成 | `check:arch` 当前已通过 |
| 巨石文件拆分 | 已完成（首轮） | 前后端行数治理已完成，baseline 已清空 |
| 持久化统一 | 已完成（当前方案范围内） | connections/tasks/config/AI runtime 已后端化，scripts 已切本地文件 |
| IPC 契约测试 | 进行中 | 已覆盖 daemon protocol、realtime、connections、profiles、scripts、AI domain、workspace window、sftp、desktop、runtime session requests 等主干 DTO，`contract_` 测试已达到 29 个 |
| CI 质量门禁 | 已完成 | `lint` / `check:arch` / `check:i18n` / `check:lines` / Rust check / scheduler tests 已接入 CI |
| 可观测性收口 | 进行中 | daemon RPC / realtime / scheduler / viewer / monitor 已补统一日志，`docs/tracing-guidelines.md` 与 `docs/performance-baseline.md` 已落地，仍待后续积累 profiling 实测数据 |
| 打包与验收 | 已完成（Windows 首轮） | Windows 预检脚本、NSIS bundling、MSI bundling、release checklist 已落地，仓库镜像由 GitHub Actions 维护 |

---

## 13. 一句话判断

MShellX 的底子很好，尤其是 daemon 化、会话抽象、实时通道、多窗口意图这几块都不是“玩具设计”；但它已经从“拼功能阶段”跨到“要控制复杂度阶段”了。现在最值钱的工作，是把安全、边界、拆分和契约治理补齐，这会直接决定它能不能从一个有潜力的桌面工具，走成一个可持续演进的远程工作台产品。
