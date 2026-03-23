<div align="center">

<h1>MShellX</h1>

<img src="./src-tauri/branding/mshellx-icon-source-1024.png" alt="MShellX" width="144" />

<p><strong>现代化跨平台远程工作台</strong></p>

<p>终端 · 文件传输 · 桌面会话 · 系统监控</p>

[English](./README.md) · [Gitee](https://gitee.com/ming-hao-wang1/msell-x)

</div>

---

## 快速导航

- [核心能力](#核心能力)
- [平台支持](#平台支持)
- [务实比较](#务实比较)
- [界面截图](#界面截图)
- [当前状态](#当前状态)
- [快速开始](#快速开始)
- [文档导航](#文档导航)

## 核心能力

### 统一远程工作区
- 支持 SSH、MOSH、Telnet、Rlogin、Serial、RDP、VNC 等连接配置管理
- 提供终端会话与桌面会话的标签式工作区
- 支持连接树、最近连接、快速入口、独立窗口等基础工作流

### 终端与文件操作
- 基于 xterm.js 的终端渲染
- 面向 SSH 会话的远程文件面板
- 支持远程编辑、上传/下载、传输记录、命令历史等能力

### 桌面与监控
- 集成 RDP / VNC 相关桌面会话页面
- 提供系统信息、进程列表、网络趋势、端口转发等工具
- 已有 FPS、画质、低性能模式等相关设置

### 脚本、任务与设置
- 脚本管理页
- 任务调度页
- 系统、主题、终端、监控、AI、帮助等设置页

### AI 助手
- 已有全局悬浮入口和助手面板
- 已接入模型、Agent、Scope 等基础配置
- 相关能力开发中

---

## 平台支持

| 平台 | 当前状态 |
| --- | --- |
| Windows | 当前主要桌面目标 |
| macOS | 开发中 |
| Linux | 开发中 |

当前以 Windows 为主，macOS 和 Linux 为开发中状态。

---

## 务实比较

下面这张表刻意采用保守口径：

- `MShellX` 按当前仓库与本地实测结果描述
- `FinalShell` 与 `Xshell` 未在当前环境中安装和实测
- `MShellX` 的体积和空闲态内存来自 2026-03-22 的本地 Windows 构建产物与一次空载启动实测
- 第三方软件查不到明确信息或没有实测的数据，统一写 `未测试`
- 空闲态内存这一行**不是**三款工具同机同场景 benchmark

| 项目 | MShellX | FinalShell | Xshell |
| --- | --- | --- | --- |
| 产品定位 | 开发中的跨平台远程工作台 | 未测试 | 未测试 |
| 协议支持 | SSH、MOSH、Telnet、Rlogin、Serial、RDP、VNC | 未测试 | 官方资料可确认 SSH、SFTP、Telnet、Rlogin、Serial |
| 终端工作流 | 有 | 未测试 | 未测试 |
| 远程文件传输 | 有 | 未测试 | 未测试 |
| 桌面会话能力 | 有 | 未测试 | 未测试 |
| 监控 / 进程视图 | 有 | 未测试 | 未测试 |
| 脚本 / 任务页面 | 有 | 未测试 | 未测试 |
| AI 助手入口 | 开发中 | 未测试 | 未测试 |
| 多窗口 / 分离流程 | 有 | 未测试 | 未测试 |
| 平台支持 | Windows；macOS / Linux 开发中 | 未测试 | 官方资料可确认 Windows |
| Windows 安装包体积 | 本地 `NSIS` 安装包约 `6.80 MiB`，`MSI` 安装包约 `9.43 MiB`；`release exe` 约 `24.73 MiB` | 未测试 | 未测试 |
| 空闲态内存 | 本地空载启动 10 秒后：`Working Set` 约 `40.58 MiB`；`Private Memory` 约 `143.54 MiB` | 未测试 | 未测试 |
| 数据说明 | 本表补充的是一次本地可复查数据点 | 未在当前环境中安装和实测 | 未在当前环境中安装和实测 |

参考链接：

- FinalShell 公开站点：https://finalshell.com.cn/
- Xshell 下载页：https://www.xshell.com/zh/xshell-download/
- Xshell 数据表：https://www.xshell.com/docs/xshell8_datasheet.pdf
- Xshell 功能页：https://www.xshell.com/zh/xshell-all-features/
- Xshell 协议支持说明：https://netsarang.atlassian.net/wiki/spaces/ENSUP/pages/31588629/What%2Bprotocols%2Bdoes%2BXshell%2Bsupport

本表不是三款工具同机、同连接场景、同脚本的严格横评。

---

## 界面截图

| 首页 | 工作区 |
| --- | --- |
| ![MShellX 首页](./docs/screenshots/home.png) | ![MShellX 工作区](./docs/screenshots/workspace.png) |
| 连接管理 | 文件面板 |
| ![MShellX 连接管理](./docs/screenshots/connections.png) | ![MShellX 文件面板](./docs/screenshots/workspace-file.png) |
| 桌面会话 | 脚本页 |
| ![MShellX 桌面会话](./docs/screenshots/desktop-session.png) | ![MShellX 脚本页](./docs/screenshots/scripts.png) |
| 任务页 | 设置页 |
| ![MShellX 任务页](./docs/screenshots/task.png) | ![MShellX 设置页](./docs/screenshots/settings-system.png) |

---

## 当前状态

MShellX 当前处于开发中。

- 主要页面和主流程已经成型
- 连接、终端、设置、脚本、任务、监控这些基础面已经存在
- 桌面会话能力已接入
- AI 助手已接入主壳，相关能力开发中
- 文档、i18n、主题和稳定性相关工作仍在开发中

---

## 快速开始

### 1. 前置环境

建议先准备：

- Node.js
- pnpm
- Rust toolchain
- 对应平台的 Tauri 前置依赖

### 2. 安装依赖

```bash
git clone https://gitee.com/ming-hao-wang1/msell-x.git
cd msell-x
pnpm install
```

### 3. 启动开发环境

```bash
pnpm dev
```

只启动 Web 前端：

```bash
pnpm dev:web
```

当前仓库中的前端运行时基于 Vite 和 React Router。

### 4. 构建与检查

```bash
pnpm build
```

常用检查命令：

```bash
pnpm lint
pnpm check:i18n
pnpm check:arch
pnpm check:lines
pnpm build:web
pnpm build:desktop
```

如果当前终端识别不到 `node` / `pnpm`，可以先执行：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\check-frontend-toolchain.ps1
```

性能测量建议：

- 首页内存、GPU 占用请优先用 `release` 或安装包构建测量
- `dev` 模式的数据只适合做相对比较，不适合作为产品性能结论
- 本地可用下面的脚本采集首页空闲态内存：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\measure-home-memory.ps1
```

---

## 文档导航

- [用户指南](./docs/guide.md)
- [快捷键说明](./docs/shortcuts.md)
- [常见问题](./docs/faq.md)
- [故障排查](./docs/troubleshooting.md)

---

## 仓库结构

- `src/app`：Vite 应用入口、路由与壳层
- `src/views`：页面级视图组合
- `src/components`：可复用 UI 与领域组件
- `src/hooks`：运行时与页面行为
- `src/services`：前端服务适配层
- `src-tauri`：Tauri 外壳和 Rust 后端
- `docs`：项目文档与截图

---

## 贡献

欢迎提交 Issue 和 Pull Request。

主要协作入口：

- 仓库地址：https://gitee.com/ming-hao-wang1/msell-x
- 问题反馈：https://gitee.com/ming-hao-wang1/msell-x/issues

---

## 许可证

本项目采用 MIT License，详见 [LICENSE](./LICENSE)。
