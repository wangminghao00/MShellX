# MShellX Desktop Release Checklist

更新时间：2026-04-06

## 1. 目标

这份清单用于当前仓库的桌面发布前验收。

当前仓库里已经具备这些入口：

- `pnpm check:quality`
- `pnpm build:web`
- `pnpm build:desktop:debug`
- `pnpm build:desktop`
- `pnpm build:windows:preflight`
- `pnpm build:windows:release`
- GitHub Actions:
  - `Desktop Build`
  - `Desktop Release`
  - `Desktop Bundles`
  - `Windows Release`

## 2. 发布前必跑

### 2.1 质量门禁

```bash
pnpm check:quality
```

要求：

- `lint` 通过
- `check:arch` 通过
- `check:i18n` 通过
- `check:lines` 通过
- `check:no-daemon` 通过（无 daemon/proxy 回退）
- `check:direct-frontend` 通过（前端页面/契约关键校验）
- `check:direct-backend` 通过（直连后端关键链路回归）
- `cargo check` 通过
- Rust scheduler / contract tests 通过

### 2.2 桌面构建

```bash
pnpm build:desktop:debug
pnpm build:desktop
```

要求：

- debug / release 构建都通过
- 当前平台桌面产物可生成
- 构建过程中无回退错误

### 2.3 bundle 打包

```bash
pnpm bundle:windows   # Windows
pnpm bundle:macos     # macOS
pnpm bundle:linux     # Linux
```

要求：

- 当前平台的 bundle 产物存在
- bundle 打包过程通过

## 3. 平台专项

### 3.1 Windows

```powershell
pnpm build:windows:preflight
pnpm build:windows:release
```

额外要求：

- `NSIS` 产物存在
- `MSI` 产物存在
- Windows release 打包链路不回退

### 3.2 macOS

当前仓库已接通：

- `app`
- `dmg`
- build / release / bundle workflow

当前仍需人工确认：

- 代码签名
- notarization
- Gatekeeper 下实际安装和启动体验

### 3.3 Linux

当前仓库已接通：

- `AppImage`
- `deb`
- build / release / bundle workflow

当前仍需人工确认：

- 发行版差异
- Wayland / X11 环境差异
- 包依赖与系统库版本

## 4. 手工验收建议

直连架构页面回归建议同时参考：

- `docs/direct-connect-e2e-checklist.md`

### 4.1 桌面壳层

- 主窗口正常启动
- 主窗口关闭语义符合宿主平台预期
- 自绘标题栏 / 原生边框符合当前平台设计
- 托盘入口只在支持的平台出现

### 4.2 基础页面

- `/connections`
- `/workspace`
- `/tasks`
- `/settings`

### 4.3 主链路

- 新建 SSH 连接并保存
- 打开终端成功
- 文件面板可用
- 监控面板可打开
- 任务页面可创建 SSH / MOSH 任务

### 4.4 桌面会话

- RDP / VNC 连接入口可打开
- 独立窗口可创建
- 独立窗口可关闭并回收

## 5. 工作流说明

### `Desktop Build`

- 三端 debug 构建

### `Desktop Release`

- 三端 release 构建

### `Desktop Bundles`

- 三端 bundle 构建
- 三端 bundle 产物检查

### `Windows Release`

- Windows NSIS / MSI 专项路径
- 更贴近当前 Windows 发布链路

## 6. 当前结论

截至当前仓库状态，可以认为：

- Windows：已验证到 debug/release 构建和 NSIS/MSI 打包
- macOS：已具备 CI 验收入口，但正式签名 / 公证未完成
- Linux：已具备 CI 验收入口，但发行版级兼容性仍需人工确认

因此当前仓库已经支持“多平台桌面构建与打包”，但距离“多平台正式发布闭环”还差签名、公证和安装器级人工验收。
