# 开发指南

## 环境要求

- Node.js 20+
- pnpm 10+
- 与 `src-tauri/Cargo.toml` 对应的 Rust 工具链
- Tauri 各平台构建依赖

## 安装依赖

```bash
pnpm install
```

## 启动开发环境

桌面开发模式：

```bash
pnpm run dev
```

仅启动 Web：

```bash
pnpm run dev:web
```

## 质量检查

```bash
pnpm run lint
pnpm run check:arch
pnpm run check:i18n
pnpm run check:lines
```

Rust 侧检查：

```bash
cargo check --manifest-path src-tauri/Cargo.toml
```

## 构建

```bash
pnpm run build:web
pnpm run build:desktop
```

## 打包命令

```bash
pnpm run bundle:windows
pnpm run bundle:macos
pnpm run bundle:linux
```

## 仓库结构

- `src/app`：路由入口
- `src/views`：页面级视图
- `src/components`：可复用 UI 与领域模块
- `src/hooks`：行为与运行时集成
- `src/services`：前端服务边界层
- `src/models`：领域模型与辅助逻辑
- `src/stores`：共享客户端状态
- `src-tauri`：原生运行时、Tauri 命令和协议服务
- `scripts`：质量检查与打包辅助脚本

## 开发约定

- 路由入口保持轻量，业务组合放在 `src/views`
- 可复用交互逻辑放在 `src/hooks`
- 运行时能力优先通过 `src/services/api` 访问，不在零散组件里直接调用命令
- 新文档统一采用中英成对文件
- 涉及可见 UI 变更时，应在文档或 PR 中补真实截图

## 开发预览

![开发环境工作区预览](./docs/screenshots/workspace.png)

## 当前重点重构区域

- 工作区和任务页中的超长文件
- 脚本模块的后端持久化迁移
- 更完整的 SFTP 传输编排链路
