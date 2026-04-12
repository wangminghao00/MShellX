# Daemon 下线后页面回归清单（直连版）

更新时间：2026-04-06

## 1. 预检查（后端）

在仓库根目录执行：

```powershell
pnpm check:no-daemon
pnpm check:direct-frontend
pnpm check:direct-backend
```

如果当前环境无 `pnpm`，可直接执行：

```powershell
powershell -ExecutionPolicy Bypass -File ./scripts/verify-direct-connect-backend.ps1
```

通过标准：

- 无 `daemon/proxy` 残留符号
- 前端页面与命令契约关键检查通过
- `cargo check` 通过
- `window_registry_` / `workspace_window_title_` / `desktop_window_title_` 测试通过
- `scheduler_` / `contract_` 回归通过

## 2. 页面回归矩阵（前端）

### `/home`

- 应用启动后主页可见，顶部导航可切换到各业务页。
- 打开子窗口（workspace/desktop）后，主窗口保持可用。

### `/connections`

- 连接树加载正常。
- 连接配置 CRUD 正常。
- 导入/导出正常。
- 打开连接进入 workspace 正常。

### `/workspace`

- 连接后终端可打开与重连。
- SFTP 浏览与上传/下载可用。
- remote exec 正常返回结果。
- monitoring 面板可订阅并刷新。
- port forward 新建/替换/关闭可用。
- 跨窗口 transfer（create/claim/commit/abort）完整链路可用。

### `/tasks`

- 任务 CRUD 正常。
- run now 可触发并写入运行历史。
- scheduler websocket 事件可达前端。

### `/scripts`

- 脚本 CRUD 正常。
- 与 tasks 页面联动刷新正常。

### `/settings/system|terminal|theme|help`

- 配置读写正常。
- 系统环境读取正常。
- 页面主题切换与展示正常。

### `/settings/ai` + 全局 AI 面板

- provider/vector/source/thread/run/action 可用。
- AI 流式消息可订阅、取消与恢复。

### `/desktop/rdp|vnc`

- desktop open/snapshot/reconnect 正常。
- trust/fingerprint/ca 操作可用。
- desktop realtime 认证、订阅、重连正常。

## 3. 多窗口专项

- `workspace_windows_spawn_process` 返回成功（`pid` 可为空）。
- `desktop_process_spawn` 返回成功（`pid` 可为空）。
- 新窗口能通过 `*_get_launch_context` 拿到一次性上下文并消费。
- 窗口关闭后，`WindowIdentityRegistry` 映射被回收，无幽灵订阅。

## 4. 验收结论模板

可在 PR 描述中附上：

```text
[Direct Connect Validation]
- check:no-daemon: PASS
- check:direct-frontend: PASS
- check:direct-backend: PASS
- Page smoke: PASS (/home /connections /workspace /tasks /scripts /settings /desktop /ai)
- Multi-window transfer: PASS
- Realtime reconnect/auth: PASS
```
