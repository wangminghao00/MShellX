# 发布指南

## 发布目标

本项目首个公开开源版本以 Gitee 为首发平台。

## 发布前检查

- 更新 `CHANGELOG.md` 与 `CHANGELOG.zh-CN.md`
- 核对以下版本号是否一致：
  `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`
- 执行质量检查：

```bash
pnpm run lint
pnpm run check:arch
pnpm run check:i18n
pnpm run check:lines
cargo check --manifest-path src-tauri/Cargo.toml
```

- 确认根目录文档导航完整
- 确认截图与中英文文档内容已同步更新

## 构建与打包

桌面构建：

```bash
pnpm run build:desktop
```

各平台打包：

```bash
pnpm run bundle:windows
pnpm run bundle:macos
pnpm run bundle:linux
```

## Windows 打包

```bash
pnpm run bundle:windows
pnpm run bundle:windows:nsis
pnpm run bundle:windows:msi
```

## macOS 打包

```bash
pnpm run bundle:macos
pnpm run bundle:macos:app
pnpm run bundle:macos:dmg
```

## Linux 打包

```bash
pnpm run bundle:linux
pnpm run bundle:ubuntu
pnpm run bundle:ubuntu:deb
pnpm run bundle:ubuntu:appimage
```

## Gitee 发布步骤

1. 将发布分支与 tag 推送到 Gitee
2. 在 Gitee 创建对应的 Release
3. 上传桌面安装包、压缩包与校验文件
4. 将 `CHANGELOG.md` 与 `CHANGELOG.zh-CN.md` 中对应版本内容整理为发布说明
5. 检查根 README、路线图和支持文档中的链接是否仍然有效

## 建议发布产物

- 源码压缩包
- Windows 安装包
- macOS 安装包/应用包
- Linux 安装包
- 校验信息与版本说明
