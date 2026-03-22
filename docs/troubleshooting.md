# MShellX 故障排查

> 以当前仓库和开发环境为准，优先解决“项目跑不起来、页面打不开、会话不可用、打包失败”这类真实问题。

相关入口：[项目首页](../README.zh-CN.md) · [使用指南](./guide.md) · [常见问题](./faq.md)

## 快速导航

- [环境与启动](#trouble-dev)
- [Rust / Tauri 侧](#trouble-native)
- [前端与文案校验](#trouble-frontend)
- [运行时功能问题](#trouble-runtime)
- [打包问题](#trouble-build)
- [提交问题前建议](#trouble-issue)

<a id="trouble-dev"></a>
## 环境与启动

### 开发环境起不来

先检查下面几项：

```bash
node -v
pnpm -v
rustc -V
cargo -V
```

如果这里有命令不存在，先修环境，不要直接怀疑项目代码。

### `pnpm dev` 失败

排查顺序建议：

1. 先单独运行：

```bash
pnpm dev:web
```

2. 确认 `http://localhost:3000` 是否可访问
3. 再运行：

```bash
pnpm dev
```

常见原因：

- Node.js / pnpm 不在 PATH
- Tauri 前置依赖未安装
- 3000 端口被占用
- 前端编译本身就已经报错

<a id="trouble-native"></a>
## Rust / Tauri 侧

### 原生层检查

如果怀疑是原生层问题，先跑：

```bash
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib --no-run
```

如果这里就失败，先看 Rust 报错，再决定是不是前端问题。

<a id="trouble-frontend"></a>
## 前端与文案校验

### 最近改动后出现文案或页面行为异常

如果你怀疑是最近的前端改动引起的：

```bash
pnpm lint
pnpm check:i18n
pnpm check:arch
pnpm check:lines
```

这几个命令分别可以帮助检查：

- 代码规范问题
- 多语言 key 是否对齐
- 架构边界检查
- 文件行数检查

<a id="trouble-runtime"></a>
## 运行时功能问题

### 工作区里终端不可用

更真实的排查方式是看当前标签是不是“真正的会话标签”。

先确认：

- 当前不是 launcher 卡片
- 连接确实已经建立
- 当前协议是工作区已接入的终端协议

如果 UI 提示 `Session not found`、`Shell session unavailable` 或类似信息，优先按下面顺序排查：

1. 重新连接
2. 回到连接页重新打开
3. 检查原生后端是否正常

### 文件面板不可用

文件面板通常要求：

- 当前会话支持 SSH 文件操作
- 当前标签有有效会话

常见现象：

- 没有会话时显示空状态卡片
- 会话失效时显示加载失败或重连提示

优先做法：

1. 重新连接当前会话
2. 确认连接使用的是 SSH 能力链路
3. 再尝试打开文件面板

### 桌面页打不开 / 黑屏 / 提示缺少参数

当前桌面页不是普通独立页面入口，必须从运行时会话流程进入。

如果你是手动输入 URL 打开的，优先改成：

- 从连接页入口进入
- 从工作区里打开桌面会话
- 从独立窗口流程进入

### AI 助手看起来“不完整”

这是当前仓库的真实状态之一。

排查前先确认预期：

- 当前 AI 面板已经接入主壳
- 能力和体验还在持续完善
- 如果你看到“需要确认”“能力受限”“工具调用失败”之类提示，这通常说明当前设计就是受控调用，而不是完整开放代理

<a id="trouble-build"></a>
## 打包问题

### 构建或打包失败

优先确认使用的是仓库里已有的脚本：

```bash
pnpm build
pnpm build:web
pnpm build:desktop
pnpm bundle:windows
pnpm bundle:macos
pnpm bundle:linux
```

如果是 Windows 打包，也可以检查：

```bash
pnpm prepare:windows-tools
pnpm brand:windows
```

<a id="trouble-issue"></a>
## 提交问题前建议

### 该怎么提交问题

如果排查后仍无法解决，建议带上这些信息再提 Issue：

- 操作系统和版本
- 你运行的命令
- 报错全文
- 是否是 `pnpm dev`、`pnpm build`、还是运行时页面行为问题
- 复现步骤

问题反馈地址：

- https://gitee.com/ming-hao-wang1/msell-x/issues
