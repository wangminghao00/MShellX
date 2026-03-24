# MShellX 故障排查

> 以当前仓库和开发环境为准，优先解决“项目跑不起来、桌面程序拉不起来、打包失败、启动 smoke 失败”这类真实问题。

相关入口：[项目首页](../README.zh-CN.md) · [使用指南](./guide.md) · [多平台支持说明](./platform-support.md)

## 快速导航

- [开发环境](#开发环境)
- [桌面构建与启动](#桌面构建与启动)
- [多平台依赖](#多平台依赖)
- [运行时差异](#运行时差异)
- [提交问题前建议](#提交问题前建议)

## 开发环境

先确认基础工具存在：

```bash
node -v
pnpm -v
rustc -V
cargo -V
```

如果这些命令本身不存在，先修环境，不要直接怀疑仓库代码。

### `pnpm dev` 起不来

建议按顺序排查：

```bash
pnpm dev:web
pnpm dev
```

常见原因：

- Node.js / pnpm 不在 PATH
- Tauri 前置依赖未安装
- 3000 端口被占用
- 前端构建本身失败

## 桌面构建与启动

### 先看质量门禁

```bash
pnpm check:quality
```

如果这里不过，先解决：

- `lint`
- `check:arch`
- `check:i18n`
- `check:lines`
- `cargo check`
- Rust scheduler / contract tests

### 桌面二进制 smoke

当前仓库已经有三类桌面 smoke：

```bash
pnpm smoke:desktop:build
pnpm smoke:desktop:release
pnpm smoke:desktop:bundle
```

它们的区别：

- `build`：验证 debug 二进制是否能构建并启动
- `release`：验证 release 二进制是否能构建并启动
- `bundle`：验证 bundle 产物是否存在，并做 bundle 级启动 smoke

### `smoke:desktop:*` 失败

优先看失败阶段：

1. 前端 smoke 断言失败
2. `next build` 失败
3. `tauri build --no-bundle` 失败
4. ready 文件等待超时
5. 应用退出码不为 `0`

如果是 ready 文件超时，通常说明：

- 应用没有真正拉起主窗口
- 页面加载未进入 `PageLoadEvent::Finished`
- 宿主缺少 WebView / GTK 依赖

### Windows 专项 smoke

```powershell
pnpm smoke:windows:preflight
pnpm smoke:windows:release
```

如果 Windows bundling 失败，先确认：

```powershell
pnpm prepare:windows-tools
```

## 多平台依赖

### Linux

当前 CI 中安装的关键依赖：

- `xvfb`
- `libwebkit2gtk-4.1-dev`
- `libgtk-3-dev`
- `libayatana-appindicator3-dev`
- `librsvg2-dev`
- `patchelf`

如果 Linux 上构建或启动失败，先对照这组依赖检查。

### macOS

当前仓库已经具备 build / release / bundle smoke 基线，但正式分发还缺：

- Code signing
- Notarization

如果你在本地能构建 `.app` / `.dmg`，但系统拦截运行，优先检查签名与 Gatekeeper。

## 运行时差异

### 为什么 Linux / macOS 没有 Windows 那种自绘标题栏

这是当前代码里的有意设计：

- `customTitleBar` 只在支持的平台启用
- Linux / macOS 更偏向原生窗口行为

这不属于 bug，除非宿主能力判断本身出错。

### 为什么“最小化到托盘”有的平台没有

托盘能力已经做成 capability 驱动：

- Windows / macOS：可用
- Linux：当前不默认承诺

如果 UI 不显示这个入口，先检查是不是平台预期行为。

### MOSH 提示本机客户端未找到

当前应用会检测：

- `PATH`
- 常见安装目录
- `MSHELLX_MOSH_CLIENT_PATH`

如果仍提示未找到，请先安装 `mosh-client`，或显式设置环境变量。

### RDP 在非 Windows 宿主提示 NLA / CredSSP 降级

这是当前已知边界，不是误报。

当前仓库中：

- Windows 宿主：保留 CredSSP / NLA 能力
- 非 Windows 宿主：显式降级，不伪支持

如果远端服务器强制要求严格 NLA，请优先使用 Windows 宿主构建。

### 远端 Windows 主机的监控 / 会话工具

当前仓库已经开始按远端系统分流：

- Unix-like：走 `sh / ps / ss / traceroute / curl`
- Windows：走 PowerShell / `tracert` / `Test-NetConnection`

如果仍然失败，请记录远端系统版本和完整报错。

## 提交问题前建议

建议附上这些信息：

- 宿主操作系统与版本
- 远端系统类型（如果问题发生在远端监控 / 远端工具）
- 你执行的命令
- 完整报错
- 是否是 `pnpm dev`、`pnpm build`、`pnpm smoke:desktop:*` 还是运行时页面行为问题
- 复现步骤

问题反馈：

- https://gitee.com/ming-hao-wang1/msell-x/issues
