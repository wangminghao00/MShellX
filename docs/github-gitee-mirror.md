# GitHub -> Gitee 镜像说明

> 当前仓库采用 GitHub 主仓库、Gitee 镜像仓库的单向同步方案。本地开发仓库只保留 GitHub `origin`，不再保留 Gitee remote。

相关入口：[项目首页](../README.zh-CN.md) · [文档索引](./README.md) · [发布清单](./release-checklist.md)

## 1. 仓库角色

- GitHub：唯一开发源、唯一 Issue / PR 入口、唯一发布主入口
- Gitee：只读镜像仓库，由 GitHub Actions 自动同步
- 本地开发仓库：只保留 GitHub `origin`

这意味着：

- 本地不再从 Gitee `pull`
- 本地不再向 Gitee 直推
- Gitee 内容以 GitHub 为准

## 2. 分支映射

| GitHub | Gitee |
| --- | --- |
| `main` | `master` |
| `develop` | `develop` |
| `develop-deamon` | `develop-deamon` |
| `vite` | `vite` |
| `tags` | `tags` |

## 3. 本地仓库约定

迁移完成后，本地仓库应符合这些约定：

- `git remote -v` 只显示 GitHub `origin`
- `main` 跟踪 `origin/main`
- `develop` 跟踪 `origin/develop`
- `develop-deamon` 跟踪 `origin/develop-deamon`
- `vite` 跟踪 `origin/vite`

推荐迁移命令：

```bash
git remote set-url origin https://github.com/wangminghao00/MShellX.git
git fetch --prune origin
git branch main master
git branch develop-deamon origin/develop-deamon
git branch --set-upstream-to=origin/main main
git branch --set-upstream-to=origin/develop develop
git branch --set-upstream-to=origin/develop-deamon develop-deamon
git branch --set-upstream-to=origin/vite vite
```

推荐的首次推送顺序：

1. 推送 `main`
2. 推送 `develop`
3. 推送 `develop-deamon`
4. 推送 `vite`
5. 推送 tags

## 4. GitHub Actions 工作流

工作流文件：

- `.github/workflows/github-to-gitee-mirror.yml`

触发条件：

- push 到 `main`
- push 到 `develop`
- push 到 `develop-deamon`
- push 到 `vite`
- tag push
- delete
- `workflow_dispatch`

同步行为：

- GitHub `main` 强同步到 Gitee `master`
- GitHub `develop` 强同步到 Gitee `develop`
- GitHub `develop-deamon` 强同步到 Gitee `develop-deamon`
- GitHub `vite` 强同步到 Gitee `vite`
- tags 同步到 Gitee tags
- 使用 `concurrency` 串行化镜像任务，避免并发 push 冲突
- 使用 `--prune` 与分支删除推送保持 Gitee 镜像分支和 tags 与 GitHub 一致

## 5. 需要配置的 Secrets

GitHub 仓库 `Settings -> Secrets and variables -> Actions` 中需要配置：

- `GITEE_USERNAME`
- `GITEE_TOKEN`

建议：

- `GITEE_TOKEN` 使用只覆盖当前镜像仓库所需权限的令牌
- 先在 Gitee 本地验证该账号对目标仓库具备推送权限

## 6. 手工重跑方式

如果需要手工补同步：

1. 打开 GitHub 仓库的 `Actions`
2. 进入 `GitHub to Gitee Mirror`
3. 点击 `Run workflow`

适用场景：

- 刚配置完 Secrets
- 首次完成分支迁移
- Gitee 镜像落后于 GitHub

## 7. 常见失败排查

### Secrets 缺失

现象：

- workflow 很快失败

优先检查：

- `GITEE_USERNAME` 是否存在
- `GITEE_TOKEN` 是否存在

### Gitee 认证失败

现象：

- push 到 Gitee 阶段失败

优先检查：

- token 是否过期
- 账号是否有仓库写权限
- 仓库地址是否仍是 `https://gitee.com/ming-hao-wang1/mshell-x.git`

### 某个分支没有同步

优先检查：

- GitHub 分支名是否在工作流触发列表里
- 是否触发到了 `main / develop / develop-deamon / vite` 之一
- delete 事件后是否手工重跑过 workflow

### 删除后的镜像没有及时收敛

优先检查：

- 最近一次 workflow 是否跑到了 `delete` 事件
- workflow 日志里是否执行了 `--prune` tag 同步
- Gitee 侧目标分支是否仍被保护，导致删除 push 被拒绝

### tag 没有同步或没有删除

优先检查：

- GitHub 上的 tag 是否已真实创建或删除
- 最近一次 mirror workflow 是否成功跑完
