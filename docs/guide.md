# MShellX 使用指南

> 面向第一次上手仓库、准备启动开发环境，或者想快速了解当前桌面能力边界的读者。

相关入口：[项目首页](../README.zh-CN.md) · [文档索引](./README.md) · [功能总览](./features-overview.md) · [多平台支持说明](./platform-support.md)

## 快速导航

- [核心页面](#核心页面)
- [界面预览](#界面预览)
- [推荐体验路径](#推荐体验路径)
- [桌面能力差异](#桌面能力差异)
- [常用命令](#常用命令)
- [当前边界](#当前边界)

## 核心页面

| 页面 | 说明 |
| --- | --- |
| `/connections` | 创建、编辑、导入导出连接配置 |
| `/workspace` | 终端、文件、监控、桌面会话的主工作区 |
| `/tasks` | 调度任务与运行历史 |
| `/scripts` | 脚本管理 |
| `/settings/*` | 系统、主题、终端、AI、帮助等设置 |

仓库协作入口说明：

- GitHub 是唯一主仓库
- Gitee 是只读镜像
- 本地开发请从 GitHub clone

如果你只想快速判断仓库主流程是否跑通，建议优先看：

1. `Connections`
2. `Workspace`
3. `Settings / System`

## 界面预览

| 页面 | 截图 |
| --- | --- |
| 主页 | ![MShellX 首页](./screenshots/home.png) |
| 工作区 | ![MShellX 工作区](./screenshots/workspace.png) |
| 连接管理 | ![MShellX 连接管理](./screenshots/connections.png) |
| 文件面板 | ![MShellX 文件面板](./screenshots/workspace-file.png) |
| 桌面会话 | ![MShellX 桌面会话](./screenshots/desktop-session.png) |
| 任务与设置 | ![MShellX 任务页](./screenshots/task.png) |

## 推荐体验路径

### 1. 先建立 SSH 会话

当前最完整的工作流仍然围绕 SSH：

- 终端会话
- 远程文件面板
- 命令历史
- 调度任务执行
- 大部分监控入口

建议先创建一条 SSH 连接，再验证以下链路：

1. 打开终端
2. 运行 `pwd`
3. 切换目录后确认文件面板是否跟随
4. 下载 / 上传一个文件

### 2. 再看桌面会话

RDP / VNC 页面已经接入：

- 桌面会话窗口
- 独立窗口打开
- 性能档位与 FPS 设置
- 证书 / 信任相关能力

但要注意：

- RDP 的宿主能力并不完全跨平台等价
- 非 Windows 宿主会对 CredSSP / NLA 做降级提示

### 3. 最后看桌面壳行为

当前桌面壳的行为已经按宿主平台分流：

- Windows：自绘标题栏 + 托盘
- macOS：优先原生窗口行为
- Linux：优先原生窗口边框，托盘不默认承诺可用

## 桌面能力差异

当前仓库里，前端会从宿主环境读取平台能力，而不是只判断是否运行在 Tauri 中。

已接入的能力包括：

- `tray`
- `customTitleBar`
- `nativeDrop`
- `moshLookup`
- `rdpCredSsp`

用户能直接感知到的差异：

- 默认下载目录来自用户 `Downloads`，不再使用安装目录
- 自绘标题栏只在支持的平台显示
- MOSH 编辑器会提示本机是否检测到 `mosh-client`
- 非 Windows 宿主上的 RDP 会显示 CredSSP / NLA 降级提示
- 会话工具中的路由追踪、测速会按远端系统生成不同命令

## 常用命令

### 开发与质量

```bash
pnpm dev
pnpm dev:web
pnpm lint
pnpm check:i18n
pnpm check:arch
pnpm check:lines
pnpm check:quality
```

### 桌面构建与打包

```bash
pnpm build:web
pnpm build:desktop:debug
pnpm build:desktop
```

### Windows 专项

```powershell
pnpm build:windows:preflight
pnpm build:windows:release
```

### 仓库与镜像

建议使用：

- GitHub 仓库：https://github.com/wangminghao00/MShellX
- GitHub Issues：https://github.com/wangminghao00/MShellX/issues
- Gitee 镜像：https://gitee.com/ming-hao-wang1/mshell-x

## 当前边界

截至当前仓库状态，可以这样理解：

- Windows 已本地验证到 debug/release 构建与 NSIS/MSI 打包
- macOS / Linux 已具备代码与打包命令层面的基线，但仍需真实宿主验证
- macOS 的签名、公证仍未接入正式发布凭据
- Linux 的发行版级兼容性仍需实机验证
- “支持多平台桌面构建与打包” 不等于 “所有远程协议在所有平台完全等价”
