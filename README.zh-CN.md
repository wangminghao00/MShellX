# MShellX

MShellX 是一个基于 Next.js 与 Tauri 构建的跨平台远程运维桌面客户端。

它将终端访问、桌面协议、SFTP 文件管理、定时任务、脚本库、系统监控以及 AI 助手整合到一个原生应用中。

## 核心能力

- 支持 SSH、MOSH、Telnet、Rlogin、Serial、RDP、VNC 的连接管理
- 工作区标签页支持终端会话与桌面会话
- 内置 SFTP 远程文件浏览与操作
- 脚本库与任务调度
- 系统监控、进程查看与端口转发
- 主题、终端、AI、运行时配置
- 面向 Gitee 首发的开源仓库结构与发布流程

## 平台支持

- Windows：当前优先支持，已具备安装包与打包脚本
- macOS：已预留 Tauri 打包链路
- Linux：已预留 AppImage、deb、rpm 打包命令

## 截图位置

### 首页

![MShellX 首页](./docs/screenshots/home.png)

### 工作区

![MShellX 工作区](./docs/screenshots/workspace.png)

### 连接管理

![MShellX 连接管理](./docs/screenshots/connections.png)

### SFTP 文件面板

![MShellX 文件面板](./docs/screenshots/workspace-files.png)

### 桌面协议会话

![MShellX 桌面协议会话](./docs/screenshots/desktop-session.png)

### 脚本管理

![MShellX 脚本管理](./docs/screenshots/scripts.png)

### 定时任务

![MShellX 定时任务](./docs/screenshots/tasks.png)

### 设置页

![MShellX 系统设置](./docs/screenshots/settings-system.png)

## 快速开始

```bash
pnpm install
pnpm run dev
```

常用命令：

```bash
pnpm run lint
pnpm run check:arch
pnpm run check:i18n
pnpm run check:lines
pnpm run build:web
pnpm run build:desktop
```

## 文档导航

- [架构说明](./ARCHITECTURE.zh-CN.md)
- [开发指南](./DEVELOPMENT.zh-CN.md)
- [发布指南](./RELEASE.zh-CN.md)
- [路线图](./ROADMAP.zh-CN.md)
- [更新记录](./CHANGELOG.zh-CN.md)
- [参与贡献](./CONTRIBUTING.zh-CN.md)
- [支持与反馈](./SUPPORT.zh-CN.md)
- [安全策略](./SECURITY.zh-CN.md)
- [行为准则](./CODE_OF_CONDUCT.zh-CN.md)

英文文档入口：

- [English README](./README.md)

Gitee 协作模板：

- [缺陷反馈模板](./.gitee/ISSUE_TEMPLATE/bug_report.zh-CN.md)
- [功能建议模板](./.gitee/ISSUE_TEMPLATE/feature_request.zh-CN.md)
- [Pull Request 模板](./.gitee/PULL_REQUEST_TEMPLATE.zh-CN.md)

## 当前状态

MShellX 目前已经具备可用的桌面运维客户端基础能力，但仍有部分模块处于迭代中。

当前仍在推进的方向包括：

- 脚本模块替换浏览器本地存储 stub
- 云同步提供方的真实后端实现
- 设置页中的完整更新分发闭环
- 更完整的任务级 SFTP 传输编排
- 若干超长文件的进一步模块化拆分

详见 [ROADMAP.zh-CN.md](./ROADMAP.zh-CN.md)。

## 仓库结构

- `src/app`：路由入口
- `src/views`：页面级视图组合
- `src/components`：可复用组件
- `src/hooks`：前端行为与运行时集成
- `src/services`：前端服务适配层
- `src-tauri`：原生运行时、协议服务、命令与打包逻辑

## 许可证

本项目采用 MIT License，详见 [LICENSE](./LICENSE)。

## 贡献说明

当前首发开源平台为 Gitee。

提交 Issue 或 Pull Request 前，请先阅读 [CONTRIBUTING.zh-CN.md](./CONTRIBUTING.zh-CN.md)。
