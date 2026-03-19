# 参与贡献

感谢你为 MShellX 做出贡献。

## 协作平台

当前首发公开协作平台为 Gitee。

请通过 Gitee 仓库提交 Issue 和 Pull Request。

## 开始之前

- 先阅读项目 README 和架构文档
- 先确认是否已有相似 Issue
- 保持改动范围清晰、可评审

## 开发环境

```bash
pnpm install
pnpm run dev
```

## 必做检查

```bash
pnpm run lint
pnpm run check:arch
pnpm run check:i18n
pnpm run check:lines
cargo check --manifest-path src-tauri/Cargo.toml
```

## Pull Request 要求

- 说明修改内容和目的
- 如果涉及 UI 改动，请补真实截图
- 如果对外行为有变化，请同步更新中英文文档
- 不要引入新的死代码、占位逻辑或重复抽象

## 文档规则

所有对外文档必须成对维护：

- 英文：`*.md`
- 中文：`*.zh-CN.md`

## 提交范围建议

建议每个 PR 聚焦在一个主题：

- 一个功能
- 一类清理
- 一批文档

## 代码质量说明

- 保留 `src/app`、`src/views`、`src/components`、`src/hooks` 的合理分层
- 对真正无用的代码直接删除，不保留注释式死代码
- 尚未完成的能力请写入 `ROADMAP.zh-CN.md`，不要用模糊代码隐藏状态
