# Windows 发布验收 Checklist

更新时间：2026-03-24

## 1. 目标

这份清单用于 Windows 首发前的最小发布验收。

当前仓库里已经有这些入口：

- `pnpm check:quality`
- `pnpm smoke:windows:preflight`
- `pnpm smoke:windows:release`
- 手动 GitHub Actions workflow：
  [windows-release-smoke.yml](d:/Code/r_code/msell-x/.github/workflows/windows-release-smoke.yml)

## 2. 发布前必跑

### 2.1 质量门禁

执行：

```powershell
pnpm check:quality
```

要求：

- `lint` 通过
- `check:arch` 通过
- `check:i18n` 通过
- `check:lines` 通过
- `cargo check` 通过
- `scheduler_` / `contract_` Rust 测试通过

### 2.2 Windows 预检

执行：

```powershell
pnpm smoke:windows:preflight
```

要求：

- 质量门禁通过
- 脚本执行成功
- 不要求产出安装包

## 3. 打包验收

### 3.1 NSIS

执行：

```powershell
powershell -ExecutionPolicy Bypass -File ./scripts/smoke-windows-release.ps1 -Bundle nsis -SkipQuality
```

验收：

- 产物目录存在：
  `src-tauri/target/release/bundle/nsis`
- 至少存在一个 `.exe`
- 当前已验证通过的命名样例：
  `MShellX_0.1.0_x64-setup.exe`

### 3.2 MSI

执行：

```powershell
powershell -ExecutionPolicy Bypass -File ./scripts/smoke-windows-release.ps1 -Bundle msi -SkipQuality -SkipPrepareTools
```

验收：

- 产物目录存在：
  `src-tauri/target/release/bundle/msi`
- 至少存在一个 `.msi`
- 当前已验证通过的命名样例：
  `MShellX_0.1.0_x64_en-US.msi`
  `MShellX_0.1.0_x64_zh-CN.msi`

### 3.3 一次性跑全量

执行：

```powershell
pnpm smoke:windows:release
```

说明：

- 会先跑质量门禁
- 再同时构建 `nsis + msi`

## 4. 安装后最小 smoke

安装包跑完后，至少手工确认以下场景：

### 4.1 安装与启动

- 安装过程成功完成
- 主程序可正常启动
- 首次启动不会报缺失依赖
- 再次启动可正常复用或拉起 backend daemon

### 4.2 基础页面

- `/connections` 可打开
- `/tasks` 可打开
- `/workspace` 可打开
- `/settings` 可打开

### 4.3 核心链路

- 新建一条 SSH 连接并保存
- 打开终端会话成功
- terminal output 正常显示
- 任务页能创建 SSH/MOSH 任务
- `scheduler-events` 能出现在任务详情里

### 4.4 持久化

- 连接重启后仍存在
- scripts 重启后仍存在
- config 重启后仍生效
- AI draft 重启后仍可恢复

### 4.5 安装包行为

- 安装目录正常
- 卸载成功
- 卸载后主程序文件被移除

## 5. 手动 workflow 用法

GitHub Actions 中运行：

- Workflow: `Windows Release Smoke`
- Input `bundle`: `none / nsis / msi / both`
- Input `skip_quality`: 正常情况下保持 `false`
- Input `clean_bundle_output`: 正常情况下保持 `true`

产物：

- `windows-nsis-bundle`
- `windows-msi-bundle`

## 6. 发布签收

发布前至少确认：

- [ ] `pnpm check:quality` 通过
- [ ] `pnpm smoke:windows:preflight` 通过
- [ ] `NSIS` 打包通过
- [ ] `MSI` 打包通过
- [ ] 安装后最小 smoke 通过
- [ ] 关键页面可打开
- [ ] SSH 连接与任务链路可工作
- [ ] 产物已归档
