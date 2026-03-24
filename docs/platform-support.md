# MShellX 多平台支持说明

> 这份文档只描述当前仓库已经落地的多平台桌面能力，不描述未来计划。

## 1. 当前状态

截至当前仓库状态：

| 项目 | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Tauri 平台配置 | 已接通 | 已接通 | 已接通 |
| 构建 smoke | 已本地验证 | 已接通 CI | 已接通 CI |
| release smoke | 已本地验证 | 已接通 CI | 已接通 CI |
| bundle smoke | 已本地验证 | 已接通 CI | 已接通 CI |
| 正式分发签名 | 视 Windows 发布策略而定 | 未完成 | 不适用签名闭环，但仍需发行版验证 |

当前可以明确说：

- 仓库已支持多平台桌面构建和启动 smoke
- Windows 已本地验证
- macOS / Linux 已建立 CI 基线

当前不能直接说：

- 三端已经全部完成正式发布闭环
- 所有远程协议在三端宿主上完全等价

## 2. 宿主能力差异

当前桌面前后端都通过宿主环境模型读取平台能力，而不是只判断“是不是 Tauri”。

### 当前暴露的能力

- `tray`
- `customTitleBar`
- `nativeDrop`
- `moshLookup`
- `rdpCredSsp`

### 当前行为

| 能力 | 当前行为 |
| --- | --- |
| `tray` | Windows / macOS 可用，Linux 不默认承诺 |
| `customTitleBar` | 仅 Windows 启用 |
| `nativeDrop` | 当前三端宿主都按能力启用 |
| `moshLookup` | 前端会显示本机是否检测到 MOSH 客户端 |
| `rdpCredSsp` | Windows 宿主保留，非 Windows 宿主显式降级 |

## 3. 默认路径策略

当前已统一：

- 数据目录
- 配置目录
- 缓存目录
- 日志目录
- 默认下载目录

关键变化：

- 默认下载目录不再取安装目录
- 当前统一落在用户级可写目录
- DB 和 daemon runtime 也走统一宿主路径策略

## 4. 远端系统差异

当前项目区分两类概念：

1. 宿主平台
2. 远端系统

这两者不是一回事。

### 已经按远端系统分流的能力

- 远端系统监控
- 远端进程列表
- 远端监听端口查询
- 会话工具中的路由追踪
- 会话工具中的测速命令

当前策略：

- Unix-like 远端：`sh / ps / ss / traceroute / curl`
- Windows 远端：PowerShell / `tracert` / `Test-NetConnection`

## 5. 本地命令

### 三端桌面 smoke

```bash
pnpm smoke:desktop:build
pnpm smoke:desktop:release
pnpm smoke:desktop:bundle
```

### Windows 专项

```powershell
pnpm smoke:windows:preflight
pnpm smoke:windows:release
```

### 常规质量门禁

```bash
pnpm check:quality
```

## 6. GitHub Actions

当前仓库已经有这些工作流：

- `Desktop Build Smoke`
- `Desktop Release Smoke`
- `Desktop Bundles`
- `Windows Release Smoke`
- `Quality Gates`

它们的职责分别是：

- `Desktop Build Smoke`：三端 debug 二进制构建并真实启动
- `Desktop Release Smoke`：三端 release 二进制构建并真实启动
- `Desktop Bundles`：三端 bundle 构建并做 bundle 级 smoke
- `Windows Release Smoke`：保持 Windows NSIS / MSI 路径稳定
- `Quality Gates`：仓库常规质量门禁

## 7. 当前仍需人工补足的部分

### macOS

- Code signing
- Notarization
- `.app` / `.dmg` 在真实宿主上的安装体验

### Linux

- 发行版差异验证
- Wayland / X11 兼容性
- AppImage / deb 在真实系统上的安装体验

### Windows

- 安装器级别的人工验收仍然建议保留

## 8. 一句话结论

当前仓库已经支持“多平台桌面打包与运行 smoke”，但还没有完成“多平台正式发布闭环”。

## 9. 相关截图

这些截图对应当前仓库里的主要桌面页面：

- ![工作区](./screenshots/workspace.png)
- ![连接管理](./screenshots/connections.png)
- ![桌面会话](./screenshots/desktop-session.png)
- ![系统设置](./screenshots/settings-system.png)
