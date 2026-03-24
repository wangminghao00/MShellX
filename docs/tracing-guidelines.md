# MShellX Tracing 字段规范

更新时间：2026-03-24  
适用范围：daemon RPC、desktop viewer、realtime websocket、scheduler、workspace spawn

## 1. 目标

这份文档约束的是“日志字段怎么打”，不是“用什么日志框架”。

当前目标：

- 让一次用户动作能在客户端、daemon、realtime、scheduler 之间串起来。
- 让日志适合本地排障，也适合后续接入更正式的 tracing / log aggregation。
- 避免把密码、密钥、完整命令、完整 payload 直接写进日志。

## 2. 通用规则

### 2.1 推荐字段

所有关键日志尽量包含这些字段中的一部分：

- `request_id`
- `execution_id`
- `connection_id`
- `session_id`
- `window_id`
- `slot_id`
- `command`
- `duration_ms`
- `outcome`
- `code`
- `attempt`

### 2.2 命名约定

- 统一使用小写 snake_case 风格字段名。
- `outcome` 只描述结果，不重复写上下文。
- `duration_ms` 一律用毫秒。
- `code` 优先写 API / AppError 对应错误码，不只写字符串消息。

### 2.3 绝对不要记录

- 明文密码
- 私钥 / passphrase
- 完整 token
- 完整 clipboard 内容
- 完整命令正文
- 完整 JSON payload

允许记录：

- `payload_bytes`
- `command_len`
- `message` 的截断摘要
- 布尔能力位、数量、耗时、状态

## 3. 链路前缀

当前代码里已经使用或建议继续使用这些前缀：

- `daemon-client-rpc`
- `daemon-rpc`
- `daemon-client-viewer`
- `daemon-viewer`
- `realtime-conn`
- `realtime-sub`
- `realtime-monitor`
- `realtime-scheduler`
- `scheduler-run`
- `workspace-spawn`

## 4. 各链路字段

### 4.1 daemon-client-rpc / daemon-rpc

起点：

- `request_id`
- `command`
- `locale`
- `addr` 或 `peer`
- `payload_bytes`

结束：

- `request_id`
- `command`
- `duration_ms`
- `code`
- `outcome`
- `message`：仅截断摘要

### 4.2 daemon-client-viewer / daemon-viewer

起点：

- `request_id`
- `session_id`
- `locale`
- `addr` 或 `peer`

结束：

- `request_id`
- `session_id`
- `duration_ms`
- `outcome`
- `code`
- `message`

viewer stream 摘要：

- `session_id`
- `duration_ms`
- `control_events`
- `frame_events`
- `frame_payload_chars`

### 4.3 realtime-conn / realtime-sub

连接：

- `request_id`
- `connection_id`
- `window_id`
- `peer`
- `duration_ms`
- `outcome`

订阅：

- `connection_id`
- `window_id`
- `slot_id`
- `session_id`
- `kind`

cleanup：

- `connection_id`
- `removed_slots`
- `notify_sessions`

### 4.4 realtime-monitor

supervisor 生命周期：

- `session_id`
- `reason`

采样：

- `session_id`
- `duration_ms`
- `summaries`
- `system_details`
- `process_details`
- `min_interval_ms`

dispatch：

- `session_id`
- `duration_ms`
- `fetched_system`
- `fetched_processes`
- `process_count`
- `summary_targets`
- `system_targets`
- `process_targets`

### 4.5 scheduler-run

执行开始：

- `execution_id`
- `task_id`
- `task_name`
- `connection_id`
- `step_count`
- `resumed`

session 打开：

- `task_id`
- `attempt`
- `host`
- `port`
- `user`
- `proxy_enabled`

step：

- `task_id`
- `attempt`
- `step_index`
- `source_step_id`
- `source_script_id`
- `command_len`
- `duration_ms`
- `outcome`
- `exit_code`
- `stdout_len`
- `message`

执行结束：

- `execution_id`
- `task_id`
- `attempt`
- `duration_ms`
- `outcome`
- `message`

### 4.6 workspace-spawn

- `exe`
- `pid`
- `context`

这里允许记录枚举型 launch context，但不要把大 payload 原文直接打印。

## 5. 推荐的 outcome 枚举

建议尽量收敛到这些值：

- `success`
- `error`
- `attached`
- `rejected`
- `invalid-ack`
- `auth-error`
- `completed`
- `failed`
- `running`
- `retrying`
- `step-start`
- `step-skip`

## 6. 日志级别建议

- `info`
  关键生命周期开始/结束、状态切换、成功摘要
- `warn`
  用户可感知失败、协议异常、重试、回退
- `debug`
  高频摘要、采样统计、cleanup、辅助定位信息

不要把高频正常事件打成 `info`：

- 每帧 viewer 数据
- 每条 terminal output
- 每次 monitor 子查询

## 7. 当前已落地情况

当前已在代码中落地的主链路：

- daemon RPC
- desktop viewer attach / stream summary
- realtime connection / subscribe / monitor / scheduler event
- scheduler execute / step lifecycle
- workspace spawn

## 8. 后续建议

下一步优先补：

- 统一 `request_id` 在跨层之间的透传能力
- 关键失败日志的 `code` 全覆盖
- profiling 基线文档
- 如果后续接入 tracing 库，保持字段名不变，优先迁移实现而不是改字段
