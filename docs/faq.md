# MShellX 常见问题

> 汇总当前仓库最常被问到的状态、开发、体验和反馈问题，尽量用仓库现状给出务实回答。

相关入口：[项目首页](../README.zh-CN.md) · [文档索引](./README.md) · [使用指南](./guide.md) · [故障排查](./troubleshooting.md)

## 快速导航

- [项目状态与定位](#faq-status)
- [开发环境与启动](#faq-dev)
- [工作区与会话](#faq-workspace)
- [AI 与文档策略](#faq-ai)
- [问题反馈](#faq-feedback)

<a id="faq-status"></a>
## 项目状态与定位

### 这个项目现在到底是什么状态？

- 主要页面和主流程已经具备开发可用性
- 终端、连接管理、设置、脚本、任务、监控、桌面会话页面都已存在
- AI、桌面分发和部分平台细节仍在持续收口

### 这个项目现在最推荐先试什么？

如果你是第一次体验，可以先试：

1. 连接管理
2. SSH 终端工作区
3. 文件面板
4. 监控面板
5. 脚本与任务页面

这是当前仓库里最容易形成完整体验闭环的一条路径。

<a id="faq-dev"></a>
## 开发环境与启动

### 为什么我运行不了 `pnpm` 或 `node`？

这通常不是项目代码问题，而是本机环境没有把 Node.js / pnpm 加入 PATH。

先确认：

- Node.js 已安装
- pnpm 已安装
- 新开的终端窗口能识别 `node -v` 和 `pnpm -v`

### 为什么 `pnpm dev` 没有正常启动桌面应用？

当前仓库的开发流程依赖：

- `pnpm dev:web` 先启动 Next.js 前端
- Tauri 再连接到本地开发服务

如果失败，通常优先检查：

- Tauri 前置依赖是否已安装
- `http://localhost:3000` 是否真的起来了
- 3000 端口是否被别的程序占用

### 为什么本地仓库只保留 GitHub remote？

因为当前仓库采用：

- GitHub 作为唯一开发源
- Gitee 作为 GitHub Actions 自动同步的镜像

这样可以避免本地同时维护两套 remote、两套 upstream 和两套手工推送流程。

<a id="faq-workspace"></a>
## 工作区与会话

### 工作区里为什么文件面板不可用？

当前文件面板依赖 SSH 能力的会话。

也就是说：

- 先有支持文件传输的会话
- 再打开文件面板

如果只是打开了 launcher 卡片，或者当前标签没有对应会话，文件操作不会可用。

### 为什么桌面页会提示缺少会话参数？

`/workspace/desktop` 这种页面不是普通静态页面入口，它需要从运行时会话流程进入。

更简单地说：

- 不要手动直接把桌面页 URL 当成普通页面打开
- 应该从连接 / 工作区 / 桌面会话入口进入

<a id="faq-ai"></a>
## AI 与文档策略

### AI 助手是不是已经完整可用？

- 已有全局入口和面板
- 已有一部分受控能力接入
- Provider、向量库、知识源和流式运行能力已落地，但工程细节还在继续打磨

### 为什么 README 里没有写性能对比或 benchmark 了？

因为当前仓库里没有正式 benchmark 数据。

为了让文档更真实，现在的文档更偏向：

- 仓库当前能力
- 实际页面
- 真实脚本命令
- 当前开发状态

而不是给出看起来漂亮但无法验证的数据。

<a id="faq-feedback"></a>
## 问题反馈

### 我应该去哪里提问题？

GitHub 主仓库：

- https://github.com/wangminghao00/MShellX

GitHub Issues：

- https://github.com/wangminghao00/MShellX/issues

Gitee 镜像入口：

- https://gitee.com/ming-hao-wang1/mshell-x
