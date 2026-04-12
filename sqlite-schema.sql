-- mshellx SQLite 初始化脚本
-- 说明：
-- 1. 贴合当前连接配置模型，覆盖 shell / desktop 协议创建所需字段。
-- 2. 目录树与连接配置拆表，保持结构清晰。
-- 3. 时间字段统一使用 13 位毫秒时间戳（INTEGER），与前端 Date.now() 一致。
-- 4. 当前仅保留实际使用的两张表，不增加索引、视图、触发器等额外结构。

-- =========================================================
-- 手动初始化前清理：删除已存在表（按依赖逆序）
-- =========================================================
-- DROP TABLE IF EXISTS transfer_task_state;
-- DROP TABLE IF EXISTS scheduler_run_state;
-- DROP TABLE IF EXISTS runtime_session_snapshots;
-- DROP TABLE IF EXISTS secrets_store;
-- DROP TABLE IF EXISTS profile_vnc_config;
-- DROP TABLE IF EXISTS profile_rdp_ha;
-- DROP TABLE IF EXISTS profile_rdp_channels;
-- DROP TABLE IF EXISTS profile_rdp_graphics;
-- DROP TABLE IF EXISTS profile_rdp_display;
-- DROP TABLE IF EXISTS profile_rdp_security;
-- DROP TABLE IF EXISTS profile_rdp_endpoint;
-- DROP TABLE IF EXISTS profile_serial_ext;
-- DROP TABLE IF EXISTS profile_mosh_ext;
-- DROP TABLE IF EXISTS profile_ssh_ext;
-- DROP TABLE IF EXISTS profile_auth_policy;
-- DROP TABLE IF EXISTS profile_terminal_policy;
-- DROP TABLE IF EXISTS profile_security_policy;
-- DROP TABLE IF EXISTS profile_transport_policy;
-- DROP TABLE IF EXISTS profile_common;
-- DROP TABLE IF EXISTS connection_profiles;
-- DROP TABLE IF EXISTS scheduler_task_runs;
-- DROP TABLE IF EXISTS scheduler_task_steps;
-- DROP TABLE IF EXISTS scheduler_tasks;
-- DROP TABLE IF EXISTS rdp_trust_store;
-- DROP TABLE IF EXISTS ssh_known_hosts;
-- DROP TABLE IF EXISTS vnc_trust_store;
-- DROP TABLE IF EXISTS connection_history;
-- DROP TABLE IF EXISTS connection_nodes;

-- =========================================================
-- 表：connection_nodes
-- 用途：保存连接管理左侧树节点。
-- 对应前端：ConnectionNodeBase / ConnectionFolderNode / ConnectionConfigNode
-- =========================================================
CREATE TABLE IF NOT EXISTS connection_nodes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('folder', 'config')),
  parent_id TEXT NULL REFERENCES connection_nodes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- =========================================================
-- 表：connection_history
-- 用途：保存最近连接历史。
-- 规则：
-- 1. 仅保留最近 10 条。
-- 2. 相同连接名称 + 相同主机地址视为同一条历史。
-- 3. 新写入时先删除旧记录，再插入新记录。
-- 4. connected_at 使用 13 位毫秒时间戳。
-- =========================================================
CREATE TABLE IF NOT EXISTS connection_history (
  history_id INTEGER PRIMARY KEY AUTOINCREMENT,
  connection_id TEXT NOT NULL REFERENCES connection_nodes(id) ON DELETE CASCADE,
  connection_name TEXT NOT NULL,
  protocol TEXT NOT NULL CHECK (protocol IN ('ssh', 'mosh', 'telnet', 'rlogin', 'serial', 'rdp', 'vnc')),
  host TEXT NOT NULL,
  port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 4000000),
  username TEXT NOT NULL DEFAULT '',
  connected_at INTEGER NOT NULL
);

-- =========================================================
-- 表：vnc_trust_store
-- 用途：保存用户批准过的 VNC 证书指纹例外，用于自签名 / 私有 CA 场景。
-- 规则：
-- 1. 作用域为 host + port + server_name + fingerprint。
-- 2. 仅在系统根验证失败后作为受控例外使用，不替代默认 TLS 校验。
-- =========================================================
CREATE TABLE IF NOT EXISTS vnc_trust_store (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host TEXT NOT NULL,
  port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
  server_name TEXT NOT NULL DEFAULT '',
  fingerprint_sha256 TEXT NOT NULL,
  approved_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  UNIQUE(host, port, server_name, fingerprint_sha256)
);

-- =========================================================
-- 表：ssh_known_hosts
-- 用途：保存 SSH 已信任的主机密钥指纹（TOFU/严格校验）。
-- 规则：
-- 1. 作用域为 host + port + key_type + fingerprint。
-- 2. 首次连接（非严格）记录指纹，后续连接匹配。
-- =========================================================
CREATE TABLE IF NOT EXISTS ssh_known_hosts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host TEXT NOT NULL,
  port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
  key_type TEXT NOT NULL,
  fingerprint_sha256 TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  UNIQUE(host, port, key_type, fingerprint_sha256)
);

-- =========================================================
-- 表：scheduler_tasks
-- 用途：保存定时任务定义，支持应用重启后恢复调度。
-- =========================================================
CREATE TABLE IF NOT EXISTS scheduler_tasks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  connection_id TEXT NOT NULL REFERENCES connection_nodes(id) ON DELETE CASCADE,
  schedule_kind TEXT NOT NULL CHECK (schedule_kind IN ('minutes', 'hours', 'daily')),
  schedule_every INTEGER NOT NULL DEFAULT 1 CHECK (schedule_every BETWEEN 1 AND 59),
  schedule_hour INTEGER NOT NULL DEFAULT 0 CHECK (schedule_hour BETWEEN 0 AND 23),
  schedule_minute INTEGER NOT NULL DEFAULT 0 CHECK (schedule_minute BETWEEN 0 AND 59),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  max_retries INTEGER NOT NULL DEFAULT 3 CHECK (max_retries BETWEEN 0 AND 20),
  retry_delay_seconds INTEGER NOT NULL DEFAULT 5 CHECK (retry_delay_seconds BETWEEN 1 AND 3600),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- =========================================================
-- 表：scheduler_task_steps
-- 用途：保存定时任务步骤，按脚本引用顺序执行。
-- =========================================================
CREATE TABLE IF NOT EXISTS scheduler_task_steps (
  id TEXT NOT NULL,
  task_id TEXT NOT NULL REFERENCES scheduler_tasks(id) ON DELETE CASCADE,
  script_id TEXT NOT NULL,
  condition TEXT NOT NULL CHECK (condition IN ('always', 'onSuccess', 'onFailure')),
  step_order INTEGER NOT NULL,
  PRIMARY KEY (task_id, id),
  UNIQUE(task_id, step_order)
);

-- =========================================================
-- 表：scheduler_task_runs
-- 用途：保存任务执行历史，用于任务页运行记录展示。
-- =========================================================
CREATE TABLE IF NOT EXISTS scheduler_task_runs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES scheduler_tasks(id) ON DELETE CASCADE,
  task_name TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

-- =========================================================
-- 表：connection_profiles（新配置域模型主表）
-- 用途：能力分层模型的 profile 主记录。
-- =========================================================
CREATE TABLE IF NOT EXISTS connection_profiles (
  profile_id TEXT PRIMARY KEY,
  node_id TEXT UNIQUE NOT NULL REFERENCES connection_nodes(id) ON DELETE CASCADE,
  protocol TEXT NOT NULL CHECK (protocol IN ('ssh', 'mosh', 'telnet', 'rlogin', 'serial', 'rdp', 'vnc')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS profile_common (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  host TEXT NOT NULL DEFAULT '',
  port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 4000000),
  username TEXT NOT NULL DEFAULT '',
  remark TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS profile_transport_policy (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  proxy_type TEXT NOT NULL DEFAULT 'none' CHECK (proxy_type IN ('none', 'http', 'socks5')),
  proxy_host TEXT NOT NULL DEFAULT '',
  proxy_port INTEGER NOT NULL DEFAULT 1080 CHECK (proxy_port BETWEEN 1 AND 65535),
  proxy_username TEXT NOT NULL DEFAULT '',
  proxy_secret_ref TEXT NOT NULL DEFAULT '',
  keepalive_seconds INTEGER NOT NULL DEFAULT 30 CHECK (keepalive_seconds BETWEEN 0 AND 3600),
  retry_max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (retry_max_attempts BETWEEN 0 AND 20),
  retry_backoff_base_ms INTEGER NOT NULL DEFAULT 500 CHECK (retry_backoff_base_ms BETWEEN 50 AND 60000),
  retry_backoff_max_ms INTEGER NOT NULL DEFAULT 5000 CHECK (retry_backoff_max_ms BETWEEN 100 AND 300000),
  jitter_ratio REAL NOT NULL DEFAULT 0.15 CHECK (jitter_ratio BETWEEN 0.0 AND 1.0),
  route_probe_timeout_ms INTEGER NOT NULL DEFAULT 2000 CHECK (route_probe_timeout_ms BETWEEN 250 AND 120000),
  route_health_window_ms INTEGER NOT NULL DEFAULT 15000 CHECK (route_health_window_ms BETWEEN 1000 AND 300000),
  transport_priority TEXT NOT NULL DEFAULT 'tcp,quic,relay',
  quic_enabled INTEGER NOT NULL DEFAULT 0 CHECK (quic_enabled IN (0, 1)),
  nat_mode TEXT NOT NULL DEFAULT 'off' CHECK (nat_mode IN ('off', 'stun-turn', 'relay')),
  stun_servers TEXT NOT NULL DEFAULT '',
  turn_servers TEXT NOT NULL DEFAULT '',
  relay_endpoint TEXT NOT NULL DEFAULT '',
  relay_token_secret_ref TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS profile_tunnel_policy (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  tunnel_enabled INTEGER NOT NULL DEFAULT 0 CHECK (tunnel_enabled IN (0, 1)),
  tunnel_host TEXT NOT NULL DEFAULT '',
  tunnel_port INTEGER NOT NULL DEFAULT 22 CHECK (tunnel_port BETWEEN 1 AND 65535),
  tunnel_auth_secret_ref TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS profile_security_policy (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  strict_remote_identity INTEGER NOT NULL DEFAULT 0 CHECK (strict_remote_identity IN (0, 1)),
  tls_mode TEXT NOT NULL DEFAULT 'auto' CHECK (tls_mode IN ('auto', 'off', 'require')),
  tls_server_name TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS profile_terminal_policy (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  terminal_encoding TEXT NOT NULL DEFAULT 'utf-8',
  terminal_type TEXT NOT NULL DEFAULT 'xterm-256color',
  startup_command TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS profile_auth_policy (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  auth_mode TEXT NOT NULL DEFAULT 'password' CHECK (auth_mode IN ('password', 'privateKey', 'keyboardInteractive')),
  password_secret_ref TEXT NOT NULL DEFAULT '',
  private_key_secret_ref TEXT NOT NULL DEFAULT '',
  private_key_passphrase_secret_ref TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS profile_ssh_ext (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  agent_forward INTEGER NOT NULL DEFAULT 0 CHECK (agent_forward IN (0, 1)),
  compression INTEGER NOT NULL DEFAULT 0 CHECK (compression IN (0, 1)),
  x11_forward INTEGER NOT NULL DEFAULT 0 CHECK (x11_forward IN (0, 1))
);

CREATE TABLE IF NOT EXISTS profile_mosh_ext (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  ssh_port INTEGER NOT NULL DEFAULT 22 CHECK (ssh_port BETWEEN 1 AND 65535),
  predict_mode TEXT NOT NULL DEFAULT 'adaptive' CHECK (predict_mode IN ('adaptive', 'always', 'never')),
  server_command TEXT NOT NULL DEFAULT '',
  udp_port_range TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS profile_telnet_ext (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  legacy_login_mode TEXT NOT NULL DEFAULT 'interactive' CHECK (legacy_login_mode IN ('interactive', 'autoPrompt'))
);

CREATE TABLE IF NOT EXISTS profile_rlogin_ext (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  legacy_login_mode TEXT NOT NULL DEFAULT 'interactive' CHECK (legacy_login_mode IN ('interactive', 'autoPrompt'))
);

CREATE TABLE IF NOT EXISTS profile_serial_ext (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  data_bits INTEGER NOT NULL DEFAULT 8 CHECK (data_bits IN (5, 6, 7, 8)),
  stop_bits TEXT NOT NULL DEFAULT '1' CHECK (stop_bits IN ('1', '1.5', '2')),
  parity TEXT NOT NULL DEFAULT 'none' CHECK (parity IN ('none', 'odd', 'even', 'mark', 'space')),
  flow_control TEXT NOT NULL DEFAULT 'none' CHECK (flow_control IN ('none', 'xon-xoff', 'rts-cts', 'dsr-dtr')),
  local_echo INTEGER NOT NULL DEFAULT 0 CHECK (local_echo IN (0, 1)),
  rts_on_connect INTEGER NOT NULL DEFAULT 1 CHECK (rts_on_connect IN (0, 1)),
  dtr_on_connect INTEGER NOT NULL DEFAULT 1 CHECK (dtr_on_connect IN (0, 1))
);

CREATE TABLE IF NOT EXISTS profile_rdp_endpoint (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  domain TEXT NOT NULL DEFAULT '',
  admin_mode INTEGER NOT NULL DEFAULT 0 CHECK (admin_mode IN (0, 1)),
  backup_targets TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS profile_rdp_security (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  security_mode TEXT NOT NULL DEFAULT 'autoSecure' CHECK (security_mode IN ('autoSecure')),
  legacy_rdp_security_enabled INTEGER NOT NULL DEFAULT 0 CHECK (legacy_rdp_security_enabled IN (0, 1)),
  tls_validation TEXT NOT NULL DEFAULT 'systemOrTrustStore' CHECK (tls_validation IN ('systemOrTrustStore', 'insecureNoValidation'))
);

CREATE TABLE IF NOT EXISTS profile_rdp_display (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  resolution TEXT NOT NULL DEFAULT '1920x1080',
  fullscreen INTEGER NOT NULL DEFAULT 0 CHECK (fullscreen IN (0, 1)),
  dynamic_resize INTEGER NOT NULL DEFAULT 1 CHECK (dynamic_resize IN (0, 1)),
  color_depth TEXT NOT NULL DEFAULT '32' CHECK (color_depth IN ('16', '24', '32'))
);

CREATE TABLE IF NOT EXISTS profile_rdp_graphics (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  smart_acceleration INTEGER NOT NULL DEFAULT 1 CHECK (smart_acceleration IN (0, 1)),
  target_fps INTEGER NOT NULL DEFAULT 30 CHECK (target_fps BETWEEN 1 AND 144)
);

CREATE TABLE IF NOT EXISTS profile_rdp_channels (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  map_clipboard INTEGER NOT NULL DEFAULT 1 CHECK (map_clipboard IN (0, 1)),
  local_drives INTEGER NOT NULL DEFAULT 0 CHECK (local_drives IN (0, 1)),
  printer_redirect INTEGER NOT NULL DEFAULT 0 CHECK (printer_redirect IN (0, 1)),
  audio_mode TEXT NOT NULL DEFAULT 'localPlayback' CHECK (audio_mode IN ('localPlayback', 'remotePlayback', 'mute'))
);

CREATE TABLE IF NOT EXISTS profile_rdp_ha (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  auto_reconnect INTEGER NOT NULL DEFAULT 1 CHECK (auto_reconnect IN (0, 1)),
  connect_timeout_ms INTEGER NOT NULL DEFAULT 8000 CHECK (connect_timeout_ms BETWEEN 1000 AND 60000),
  health_check_ms INTEGER NOT NULL DEFAULT 5000 CHECK (health_check_ms BETWEEN 1000 AND 60000)
);

CREATE TABLE IF NOT EXISTS rdp_trust_store (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host TEXT NOT NULL,
  port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
  server_name TEXT NOT NULL DEFAULT '',
  fingerprint_sha256 TEXT NOT NULL,
  approved_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  UNIQUE(host, port, server_name, fingerprint_sha256)
);

CREATE TABLE IF NOT EXISTS profile_vnc_config (
  profile_id TEXT PRIMARY KEY REFERENCES connection_profiles(profile_id) ON DELETE CASCADE,
  params_json TEXT NOT NULL,
  secret_refs_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS secrets_store (
  secret_ref TEXT PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'profile',
  cipher_text BLOB NOT NULL,
  nonce BLOB NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'plaintext',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
  config_id INTEGER PRIMARY KEY CHECK (config_id = 1),
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_provider_profiles (
  profile_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('codex', 'claudeCode', 'local')),
  base_url TEXT NOT NULL DEFAULT '',
  default_model TEXT NOT NULL DEFAULT '',
  default_embedding_model TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  timeout_ms INTEGER NOT NULL DEFAULT 30000,
  max_retries INTEGER NOT NULL DEFAULT 2,
  secret_ref TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_provider_health (
  profile_id TEXT PRIMARY KEY REFERENCES ai_provider_profiles(profile_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('unknown', 'healthy', 'degraded', 'unhealthy', 'circuitOpen')),
  last_error TEXT NOT NULL DEFAULT '',
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  circuit_open_until INTEGER NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_vector_store_profiles (
  profile_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('qdrant')),
  base_url TEXT NOT NULL DEFAULT '',
  collection_name TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  timeout_ms INTEGER NOT NULL DEFAULT 30000,
  max_retries INTEGER NOT NULL DEFAULT 2,
  secret_ref TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_knowledge_sources (
  source_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('localPath', 'remotePath', 'scripts', 'tasks', 'connections')),
  location TEXT NOT NULL DEFAULT '',
  connection_id TEXT NULL REFERENCES connection_nodes(id) ON DELETE SET NULL,
  session_id TEXT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'idle',
  config_json TEXT NOT NULL DEFAULT '{}',
  last_indexed_at INTEGER NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_ingestion_jobs (
  job_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES ai_knowledge_sources(source_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'indexed', 'degraded', 'failed', 'canceled')),
  step TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  processed_documents INTEGER NOT NULL DEFAULT 0,
  processed_chunks INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
  document_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES ai_knowledge_sources(source_id) ON DELETE CASCADE,
  path TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  body_hash TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
  chunk_id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES ai_knowledge_documents(document_id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES ai_knowledge_sources(source_id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_chat_threads (
  thread_id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_agent_runs (
  run_id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES ai_chat_threads(thread_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'canceled')),
  question TEXT NOT NULL DEFAULT '',
  answer TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  page_context_json TEXT NOT NULL DEFAULT '{}',
  provider_id TEXT NULL,
  provider_kind TEXT NULL CHECK (provider_kind IS NULL OR provider_kind IN ('codex', 'claudeCode', 'local')),
  model_snapshot TEXT NOT NULL DEFAULT '',
  task_hint TEXT NOT NULL DEFAULT 'general' CHECK (task_hint IN ('code', 'general')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_chat_messages (
  message_id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES ai_chat_threads(thread_id) ON DELETE CASCADE,
  run_id TEXT NULL REFERENCES ai_agent_runs(run_id) ON DELETE SET NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'done',
  context_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_agent_steps (
  step_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES ai_agent_runs(run_id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL DEFAULT 0,
  step_type TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'canceled')),
  detail TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT '{}',
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER NULL
);

CREATE TABLE IF NOT EXISTS ai_tool_call_records (
  record_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES ai_agent_runs(run_id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES ai_agent_steps(step_id) ON DELETE CASCADE,
  tool_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- =========================================================
-- 表：runtime_session_snapshots
-- 用途：记录运行时会话恢复点（单机强恢复）。
-- =========================================================
CREATE TABLE IF NOT EXISTS runtime_session_snapshots (
  session_id TEXT PRIMARY KEY,
  connection_id TEXT NULL REFERENCES connection_nodes(id) ON DELETE SET NULL,
  session_type TEXT NOT NULL,
  host TEXT,
  port INTEGER,
  display_name TEXT NOT NULL DEFAULT '',
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open',
  last_error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- =========================================================
-- 表：scheduler_run_state
-- 用途：任务执行检查点，应用重启后续跑。
-- =========================================================
CREATE TABLE IF NOT EXISTS scheduler_run_state (
  task_id TEXT PRIMARY KEY REFERENCES scheduler_tasks(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  current_step_index INTEGER NOT NULL DEFAULT 0,
  last_success INTEGER NOT NULL DEFAULT 1 CHECK (last_success IN (0, 1)),
  last_message TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

-- =========================================================
-- 表：transfer_task_state
-- 用途：传输任务状态持久化与恢复可观测。
-- =========================================================
CREATE TABLE IF NOT EXISTS transfer_task_state (
  task_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('upload', 'download')),
  path TEXT NOT NULL,
  status TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  transferred INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runtime_session_snapshots_updated_at
  ON runtime_session_snapshots(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_scheduler_run_state_updated_at
  ON scheduler_run_state(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_transfer_task_state_session_updated
  ON transfer_task_state(session_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_provider_profiles_updated_at
  ON ai_provider_profiles(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_vector_store_profiles_updated_at
  ON ai_vector_store_profiles(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_sources_updated_at
  ON ai_knowledge_sources(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_ingestion_jobs_source_updated
  ON ai_ingestion_jobs(source_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_documents_source_updated
  ON ai_knowledge_documents(source_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_chunks_source_document
  ON ai_knowledge_chunks(source_id, document_id, chunk_index ASC);
CREATE INDEX IF NOT EXISTS idx_ai_chat_threads_updated_at
  ON ai_chat_threads(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_thread_created
  ON ai_chat_messages(thread_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_thread_created
  ON ai_agent_runs(thread_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_agent_steps_run_order
  ON ai_agent_steps(run_id, step_order ASC);
CREATE INDEX IF NOT EXISTS idx_ai_tool_calls_run_created
  ON ai_tool_call_records(run_id, created_at ASC);
