# 架构说明

## 总览

MShellX 采用前后端分层的桌面架构：

- 前端：Next.js App Router + React
- 原生宿主：Tauri 2
- 原生服务：`src-tauri` 中的 Rust 运行时

```mermaid
flowchart LR
  UI["Next.js App Router\nsrc/app -> src/views -> src/components"]
  Hooks["Hooks + Stores\nsrc/hooks + src/stores"]
  Services["前端服务边界\nsrc/services"]
  Bridge["Tauri 命令 + loopback 实时链路"]
  Runtime["Rust 应用服务\nsrc-tauri/src/application + src/core"]
  Protocols["SSH / SFTP / 监控 / 调度 / RDP / VNC"]

  UI --> Hooks --> Services --> Bridge --> Runtime --> Protocols
```

## 前端分层

- `src/app`
  仅保留轻量路由入口，每个路由将页面交给 `src/views`。
- `src/views`
  页面级组合层，负责首页、工作区、连接管理、任务、脚本、设置等视图。
- `src/components`
  可复用 UI 与领域组件。
- `src/hooks`
  工作区运行时、SFTP、调度、桌面查看器、配置联动等行为层。
- `src/stores`
  使用 Zustand 管理配置、工作区、AI 助手、传输状态等。
- `src/services`
  前端服务适配层，负责 Tauri 命令、浏览器存储和 websocket 客户端。

## 原生运行时分层

- `src-tauri/src/api/tauri`
  Tauri 命令入口
- `src-tauri/src/application`
  应用服务层
- `src-tauri/src/core`
  运行时会话注册表与公共 trait
- `src-tauri/src/services`
  SSH、VNC、RDP、调度、监控、日志等协议/服务实现
- `src-tauri/src/protocols/shared/sftp`
  共享 SFTP 操作、进度上报、重试逻辑与并发队列

## 主要功能子系统

### 连接管理

- 树形连接存储
- 文件夹和连接配置编辑
- 多协议配置表单
- 最近连接与收藏

### 工作区

- 终端标签页与桌面标签页
- 远程目录树与文件列表
- 脚本面板、传输面板、命令历史、端口转发
- 监控卡片与详情弹层

### 任务与脚本

- 任务和脚本功能当前已可用
- 任务支持目标连接、Cron 调度和条件脚本步骤
- 脚本模块当前仍使用浏览器存储适配层，后续需要迁移到后端持久化

### 桌面协议

- 已接入 RDP 与 VNC 运行时链路
- 支持查看器控制、剪贴板、刷新、尺寸调整、带宽配置与性能快照

## 合理分层与冗余实现的边界

以下属于合理分层，不应误删：

- `src/app` 到 `src/views` 的路由包装层
- `src/views` 到 `src/components` 的页面组合层
- `src/services/api` 作为前端与 Tauri 命令之间的边界层

以下属于需要继续收敛的区域：

- 超长页面/控制器文件
- 大型工作区模块中的重复状态编排
- 功能占位和 stub 持久化层

## 当前清理方向

- 删除仓库中仅内部使用的计划、分析、检查清单类文档
- 对外正式文档统一放在仓库根目录
- 大文件拆分遵循职责边界，不做纯机械拆分
