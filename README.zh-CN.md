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
- 当前仍属于持续迭代中的能力

---

## 平台支持

| 平台 | 当前状态 |
| --- | --- |
| Windows | 当前仓库里最明确的桌面目标 |
| macOS | 已预留构建与打包命令 |
| Linux | 已预留打包命令 |

从当前仓库状态看，Windows 是最优先、最明确的目标平台。

---

## 务实比较

下面这张表刻意采用保守口径：

- `MShellX` 按当前仓库现状描述
- `FinalShell` 按其公开站点能直接确认的信息描述
- `Xshell` 按 NetSarang 官方公开资料描述
- `MShellX` 的体积和空闲态内存来自 2026-03-22 的本地 Windows 构建产物与一次空载启动实测
- `FinalShell` / `Xshell` 若官网未公开安装包大小或空闲态内存，就明确标注为未公开
- 空闲态内存这一行**不是**三款工具同机同场景 benchmark，不应理解为严格横评

| 项目 | MShellX | FinalShell | Xshell |
| --- | --- | --- | --- |
| 产品定位 | 持续开发中的跨平台远程工作台 | 以 SSH 运维管理为核心的客户端 | 成熟的终端/远程会话客户端 |
| 当前可见协议面 | 当前仓库里已出现 SSH、MOSH、Telnet、Rlogin、Serial、RDP、VNC | 公开站点主要突出 SSH、SFTP，以及服务器管理/监控能力 | 官方资料可确认 SSH、SFTP、Telnet、Rlogin、Serial 等终端相关能力 |
| 终端工作流 | 有 | 有 | 有 |
| 远程文件传输 | 有，围绕 SSH 会话提供文件面板与传输流 | 有，SFTP 是其公开重点能力之一 | 有，官方明确提供文件传输相关能力 |
| 桌面会话能力 | 有，当前仓库已接入 RDP / VNC 相关页面与运行时 | 公开定位里不是主要卖点 | 不是同类“桌面工作台”产品定位 |
| 监控 / 进程视图 | 有，已进入工作区主体验 | 公开站点明确强调服务器监控 | 更偏终端与会话工具，不是内建监控面板定位 |
| 脚本 / 任务页面 | 有 | 公开定位中不是核心卖点 | 公开定位中不是核心卖点 |
| AI 助手入口 | 有，但仍在持续完善 | 没有公开定位为核心能力 | 没有公开定位为核心能力 |
| 多窗口 / 分离流程 | 有，当前仓库包含独立工作区 / 桌面窗口流程 | 公开站点强调标签式会话管理 | 官方产品长期强调多会话管理能力 |
| 平台支持 | 当前仓库以 Windows 为主，macOS/Linux 命令已预留 | 公开站点强调 Win / macOS / Linux | 官方产品线以 Windows 为主 |
| Windows 安装包体积 | 本地 `NSIS` 安装包约 `6.80 MiB`，`MSI` 安装包约 `9.43 MiB`；`release exe` 约 `24.73 MiB` | 官网公开下载入口可见，但未标注统一安装包体积 | 官网公开下载入口可见，但未标注统一安装包体积 |
| 空闲态内存 | 本地空载启动 10 秒后：`Working Set` 约 `40.58 MiB`；`Private Memory` 约 `143.54 MiB` | 官网未公开统一空闲态内存数据 | 官网未公开统一空闲态内存数据；数据表仅给出系统要求 `RAM 512 MB / HDD 50 MB` |
| 数据说明 | 当前仓库没有维护持续更新的正式 benchmark；这里补的是一次本地可复查数据点 | 公开站点更偏功能介绍，缺少统一体积 / 空闲态内存口径 | 官方数据表给的是系统要求，不等于真实运行占用 |

参考链接：

- FinalShell 公开站点：https://finalshell.com.cn/
- Xshell 下载页：https://www.xshell.com/zh/xshell-download/
- Xshell 数据表：https://www.xshell.com/docs/xshell8_datasheet.pdf
- Xshell 功能页：https://www.xshell.com/zh/xshell-all-features/
- Xshell 协议支持说明：https://netsarang.atlassian.net/wiki/spaces/ENSUP/pages/31588629/What%2Bprotocols%2Bdoes%2BXshell%2Bsupport

如果后续真的要补“体积、空闲内存、启动时间、传输速度”这种表，比较真实的做法仍然是单独做同机、同连接场景、同测试脚本的实测，而不是直接在 README 里写一个看起来漂亮但不可复验的数字表。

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

MShellX 现在已经具备“开发版桌面远程工作台”的基本可用性，但不建议把它描述成一个已经完全产品化、完全稳定的成熟商用品。

更贴近当前仓库现状的描述是：

- 主要页面和主流程已经成型
- 连接、终端、设置、脚本、任务、监控这些基础面已经存在
- 桌面会话能力已接入，但仍在持续优化运行时和交互体验
- AI 助手已进入主壳，但能力边界仍在完善
- 部分模块还在做文档、i18n、主题和稳定性收口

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

---

## 文档导航

- [用户指南](./docs/guide.md)
- [快捷键说明](./docs/shortcuts.md)
- [常见问题](./docs/faq.md)
- [故障排查](./docs/troubleshooting.md)

---

## 仓库结构

- `src/app`：路由入口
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
