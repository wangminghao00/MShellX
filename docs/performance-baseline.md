# MShellX 性能基线

更新时间：2026-03-24  
适用范围：前端构建、daemon RPC、realtime websocket、scheduler、desktop viewer、Windows 打包

> 说明（2026-04-06）：当前主干已下线 daemon/proxy，历史文档中的 “daemon RPC / daemon viewer” 对应的是现有直连命令链路与 desktop realtime/viewer 链路，日志前缀会逐步统一迁移。

## 1. 目标

这份文档不是 benchmark 报告，而是“当前仓库建议怎么做性能验收”的基线。

使用原则：

- 先用稳定、可重复的本地命令做基线。
- 先看趋势，不急着追求单次绝对值。
- 先定位“哪条链路慢”，再决定要不要优化。

## 2. 基线命令

最新本地样例：

- [performance-sample.latest.md](d:/Code/r_code/msell-x/docs/performance-sample.latest.md)
- [performance-sample.latest.json](d:/Code/r_code/msell-x/docs/performance-sample.latest.json)
- 手动 workflow：
  [performance-sample.yml](d:/Code/r_code/msell-x/.github/workflows/performance-sample.yml)

### 2.1 前端质量与构建

```powershell
pnpm check:quality:web
```

重点观察：

- `next build` 总耗时
- 是否出现意外的 TypeScript 回退错误
- 静态页面生成是否明显变慢

### 2.2 Tauri / Rust 质量

```powershell
pnpm check:quality:tauri
```

如果需要重新生成当前机器样例：

```powershell
pnpm perf:sample
```

重点观察：

- `cargo check` 总耗时
- `scheduler_` / `contract_` 测试是否稳定
- `check:lines:tauri` 是否重新出现超限热点

### 2.3 Windows 预检

```powershell
pnpm build:windows:preflight
```

重点观察：

- 质量门禁全链路总耗时
- `build:web` 是否成为主要瓶颈

### 2.4 Windows 打包

```powershell
pnpm build:windows:release
```

或手动分开跑：

```powershell
pnpm bundle:windows:nsis
pnpm bundle:windows:msi
```

重点观察：

- `NSIS` / `MSI` 各自打包耗时
- 产物大小是否异常跳增

## 3. 关键链路观测点

### 3.1 daemon RPC

已有日志前缀：

- `daemon-client-rpc`
- `daemon-rpc`

应关注：

- `duration_ms`
- `command`
- `payload_bytes`
- `code`
- `outcome`

判断建议：

- 单次高于平时很多：优先看命令类型和 payload 大小。
- 同类命令持续偏慢：优先检查 DB 查询或跨层重复调用。

### 3.2 desktop viewer

已有日志前缀：

- `daemon-client-viewer`
- `daemon-viewer`

应关注：

- attach 耗时
- `stream-summary`
- `control_events`
- `frame_events`
- `frame_payload_chars`

判断建议：

- attach 慢：先看 session 创建链路，不先怀疑前端。
- `frame_payload_chars` 异常大：优先检查编码策略或画面尺寸。

### 3.3 realtime websocket

已有日志前缀：

- `realtime-conn`
- `realtime-sub`
- `realtime-monitor`
- `realtime-scheduler`

应关注：

- auth 到 connected 的耗时
- 订阅数量
- monitor 采样耗时
- scheduler event 广播数量

判断建议：

- 连接反复开关：优先查 token / auth / reconnect。
- monitor 采样慢：优先看远端命令、进程数和端口补查。

### 3.4 scheduler execute

已有日志前缀：

- `scheduler-run`

应关注：

- `session-open`
- `step-start`
- `step-finish`
- `attempt`
- `command_len`
- `duration_ms`
- `exit_code`

判断建议：

- `session-open` 慢：优先看连接链路，不先看脚本内容。
- `step-finish` 慢：优先定位具体 step 与命令长度，再看 stderr/stdout。
- 反复 `retrying`：优先看 failure group，而不是只看最终 failed。

## 4. 建议阈值

这些不是硬门禁，是目前建议的人工观察阈值。

### 4.1 前端

- `pnpm build:web`：
  - 日常开发机若显著超过最近常态 30% 以上，值得排查
- `task-details-panel.tsx`：
  - 当前 `504` 行，仍在 `800` 门禁内

### 4.2 Tauri / Rust

- `cargo check`：
  - 若比近期常态明显上升，优先看新增 crate 或宏展开
- `contract_` / `scheduler_`：
  - 测试必须稳定，不允许偶发红

### 4.3 Windows 产物

已验证产物参考：

- `MShellX_0.1.0_x64-setup.exe`
  - 约 `9.06 MB`
- `MShellX_0.1.0_x64_en-US.msi`
  - 约 `12.89 MB`
- `MShellX_0.1.0_x64_zh-CN.msi`
  - 约 `12.89 MB`

判断建议：

- 若安装包体积突然暴涨，优先检查：
  - 图标/资源
  - bundler 配置
  - 未预期的 debug 资源进入 release 包

## 5. 排障顺序建议

出现“感觉变慢”时，优先按这条顺序排：

1. 先确认是 `build`、`runtime`、还是 `bundle`
2. 再看对应日志前缀和 `duration_ms`
3. 再看是否是单个命令 / 单个 session / 单个 step 的局部问题
4. 最后才考虑全局重构

## 6. 当前已具备的基线能力

- 前后端质量门禁统一入口：
  - `pnpm check:quality`
- Windows 预检与打包入口：
  - `pnpm build:windows:preflight`
  - `pnpm build:windows:release`
- 关键链路结构化日志：
  - daemon RPC
  - desktop viewer
  - realtime
  - scheduler
  - workspace spawn

## 7. 后续建议

下一步最值得补的不是更多日志，而是：

- 把几次典型运行结果沉淀成固定样例
- 给 `build:web`、`cargo check`、`bundle:windows:*` 建一个简单的历史对比表
- 如后续接入更正式 tracing，再把当前字段直接映射过去，不换命名
