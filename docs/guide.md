# MShellX 使用指南

> 面向第一次上手项目、准备启动开发环境，或想快速了解主要工作流的读者。

相关入口：[项目首页](../README.zh-CN.md) · [快捷键说明](./shortcuts.md) · [常见问题](./faq.md) · [故障排查](./troubleshooting.md)

## 快速导航

- [核心页面速览](#guide-pages)
- [推荐体验路径](#guide-flow)
- [设置页重点](#guide-settings)
- [AI 助手现状](#guide-ai)
- [常用开发命令](#guide-commands)
- [当前状态](#guide-status)

<a id="guide-pages"></a>
## 核心页面速览

| 页面 | 说明 |
| --- | --- |
| 首页 | 查看应用整体入口和主要模块概览 |
| 工作区 | 终端、文件、监控和会话工具的主工作区域 |
| 连接管理 | 创建、编辑和组织连接配置 |
| 任务调度 | 编排和执行计划任务 |
| 脚本管理 | 保存、编辑和复用脚本 |
| 设置 | 调整系统、主题、终端、AI 等运行参数 |
| 帮助 | 查看辅助说明和入口信息 |

如果你只是想快速判断项目是否已经跑通，可以先看：

1. 连接管理
2. 工作区
3. 设置

<a id="guide-flow"></a>
## 推荐体验路径

### 第一步：连接管理

在 `Connections` 页面里，你可以：

- 创建连接分组
- 新建连接配置
- 编辑已有连接
- 导入 / 导出连接树

当前优先查看 SSH 路径，工作区文件面板和很多运行时能力都围绕 SSH 会话提供。

### 第二步：进入工作区

进入 `Workspace` 后，当前可以看到：

- 终端标签页
- 最近连接 / 快速开始区
- 文件面板
- 系统信息 / 进程相关监控
- 会话工具入口

- 工作区主结构已经比较完整
- 一些深层协议分支和边界行为开发中

### 第三步：脚本与任务

`Scripts` 页面适合做轻量脚本管理：

- 新建脚本
- 编辑脚本
- 保存 / 删除脚本

`Tasks` 页面适合做基础任务编排：

- 选择目标连接
- 配置 Cron 表达式
- 组合脚本步骤
- 立即执行任务

<a id="guide-settings"></a>
## 设置页重点

当前设置页已经分成多个主题明确的面板：

- `System`
- `Theme`
- `Monitor`
- `AI`
- `Terminal`
- `Help`

可以先查看这些设置：

- 语言
- 默认下载路径
- 低性能模式
- 主题与强调色
- 终端字体、字号、快捷键

<a id="guide-ai"></a>
## AI 助手现状

当前仓库中的 AI 助手已经接入主壳。

- 已有全局入口
- 已有助手面板
- 已有部分受控能力
- 相关能力开发中

<a id="guide-commands"></a>
## 常用开发命令

```bash
pnpm install
pnpm dev
pnpm dev:web
pnpm lint
pnpm check:i18n
pnpm check:arch
pnpm check:lines
cargo check --manifest-path src-tauri/Cargo.toml
```

<a id="guide-status"></a>
## 当前状态

- 主页面和主流程已经具备
- 桌面客户端架构已经清晰
- 体验、一致性、稳定性相关工作仍在开发中

## 延伸阅读

- [快捷键说明](./shortcuts.md)
- [常见问题](./faq.md)
- [故障排查](./troubleshooting.md)
