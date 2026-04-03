use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use base64::Engine as _;
use serde::{Deserialize, Serialize};

use crate::errors::{AppError, Result};
use crate::host::configure_background_command;

pub const AGENT_WORKER_MODE_FLAG: &str = "--agent-worker";
const AGENT_WORKER_REQUEST_ENV: &str = "MSHELLX_AGENT_WORKER_REQUEST_B64";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalExecWorkerRequest {
    pub command: String,
    pub workdir: String,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    pub timeout_ms: u64,
    pub max_output_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum LocalExecWorkerEvent {
    Started {
        workdir: String,
        command: String,
    },
    Stdout {
        chunk: String,
    },
    Stderr {
        chunk: String,
    },
    Completed {
        exit_code: Option<i32>,
        timed_out: bool,
        truncated: bool,
        canceled: bool,
    },
    Error {
        message: String,
    },
}

#[derive(Debug, Clone)]
pub struct LocalExecWorkerResult {
    pub stdout: String,
    pub stderr: String,
    pub combined: String,
    pub exit_code: Option<i32>,
    pub timed_out: bool,
    pub truncated: bool,
    pub canceled: bool,
}

pub fn maybe_run_agent_worker_from_env() -> Option<i32> {
    if !std::env::args()
        .skip(1)
        .any(|arg| arg == AGENT_WORKER_MODE_FLAG)
    {
        return None;
    }

    Some(match run_agent_worker_main() {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("[mshellx:agent-worker] {error}");
            1
        }
    })
}

pub fn run_local_exec_worker(
    request: &LocalExecWorkerRequest,
    mut should_cancel: impl FnMut() -> bool,
    mut on_event: impl FnMut(LocalExecWorkerEvent),
) -> Result<LocalExecWorkerResult> {
    let raw = serde_json::to_vec(request)
        .map_err(|error| AppError::Serialization(format!("Encode worker request failed: {error}")))?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(raw);
    let exe = std::env::current_exe()
        .map_err(|error| AppError::Other(format!("Resolve current executable failed: {error}")))?;

    let mut command = Command::new(exe);
    configure_background_command(&mut command);
    command.arg(AGENT_WORKER_MODE_FLAG);
    command.env(AGENT_WORKER_REQUEST_ENV, encoded);
    command.stdin(Stdio::piped());
    command.stdout(Stdio::piped());
    command.stderr(Stdio::piped());

    let mut child = command
        .spawn()
        .map_err(|error| AppError::Other(format!("Spawn local agent worker failed: {error}")))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| AppError::Other("Local agent worker stdin is unavailable".to_string()))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| AppError::Other("Local agent worker stdout is unavailable".to_string()))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::Other("Local agent worker stderr is unavailable".to_string()))?;

    let stderr_capture = Arc::new(Mutex::new(String::new()));
    let stderr_capture_clone = stderr_capture.clone();
    let stderr_thread = std::thread::spawn(move || {
        let mut reader = BufReader::new(stderr);
        let mut buffer = String::new();
        loop {
            buffer.clear();
            match reader.read_line(&mut buffer) {
                Ok(0) => break,
                Ok(_) => {
                    if let Ok(mut output) = stderr_capture_clone.lock() {
                        output.push_str(&buffer);
                    }
                }
                Err(_) => break,
            }
        }
    });

    let (tx, rx) = mpsc::channel::<std::result::Result<LocalExecWorkerEvent, String>>();
    let stdout_thread = std::thread::spawn(move || {
        let mut worker_stdout = BufReader::new(stdout);
        let mut line = String::new();
        loop {
            line.clear();
            match worker_stdout.read_line(&mut line) {
                Ok(0) => break,
                Ok(_) => {
                    let event = serde_json::from_str(line.trim_end()).map_err(|error| {
                        format!("Decode local agent worker event failed: {error}")
                    });
                    if tx.send(event).is_err() {
                        break;
                    }
                }
                Err(error) => {
                    let _ = tx.send(Err(format!(
                        "Read local agent worker output failed: {error}"
                    )));
                    break;
                }
            }
        }
    });

    let mut stdout_acc = String::new();
    let mut stderr_acc = String::new();
    let mut combined = String::new();
    let mut exit_code = None;
    let mut timed_out = false;
    let mut truncated = false;
    let mut canceled = false;
    let mut cancel_sent = false;

    loop {
        if should_cancel() && !cancel_sent {
            cancel_sent = true;
            let _ = stdin.write_all(b"cancel\n");
            let _ = stdin.flush();
        }
        let event = match rx.recv_timeout(Duration::from_millis(50)) {
            Ok(Ok(event)) => event,
            Ok(Err(message)) => return Err(AppError::InvalidPayload(message)),
            Err(RecvTimeoutError::Timeout) => {
                if let Ok(Some(_)) = child.try_wait() {
                    break;
                }
                continue;
            }
            Err(RecvTimeoutError::Disconnected) => break,
        };
        match &event {
            LocalExecWorkerEvent::Stdout { chunk } => {
                stdout_acc.push_str(chunk);
                combined.push_str(chunk);
            }
            LocalExecWorkerEvent::Stderr { chunk } => {
                stderr_acc.push_str(chunk);
                combined.push_str(chunk);
            }
            LocalExecWorkerEvent::Completed {
                exit_code: next_exit_code,
                timed_out: next_timed_out,
                truncated: next_truncated,
                canceled: next_canceled,
            } => {
                exit_code = *next_exit_code;
                timed_out = *next_timed_out;
                truncated = *next_truncated;
                canceled = *next_canceled;
            }
            LocalExecWorkerEvent::Error { message } => {
                return Err(AppError::Other(format!(
                    "Local agent worker reported error: {message}"
                )));
            }
            LocalExecWorkerEvent::Started { .. } => {}
        }
        on_event(event);
    }

    let status = child
        .wait()
        .map_err(|error| AppError::Other(format!("Wait local agent worker failed: {error}")))?;
    let _ = stdout_thread.join();
    let _ = stderr_thread.join();
    if let Ok(captured) = stderr_capture.lock() {
        stderr_acc.push_str(&captured);
    }
    if !status.success() && exit_code.is_none() && !canceled {
        return Err(AppError::Other(format!(
            "Local agent worker exited unexpectedly: {status}"
        )));
    }

    Ok(LocalExecWorkerResult {
        stdout: stdout_acc,
        stderr: stderr_acc,
        combined,
        exit_code,
        timed_out,
        truncated,
        canceled,
    })
}

fn run_agent_worker_main() -> Result<()> {
    let request = decode_request()?;
    emit_event(&LocalExecWorkerEvent::Started {
        workdir: request.workdir.clone(),
        command: request.command.clone(),
    })?;

    let shell = build_shell_command(&request.command);
    let mut command = Command::new(shell.program);
    command.args(shell.args);
    command.current_dir(&request.workdir);
    command.stdin(Stdio::null());
    command.stdout(Stdio::piped());
    command.stderr(Stdio::piped());
    command.env_clear();
    for (key, value) in &request.env {
        command.env(key, value);
    }

    let mut child = command
        .spawn()
        .map_err(|error| AppError::Other(format!("Spawn local command failed: {error}")))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| AppError::Other("Local command stdout is unavailable".to_string()))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::Other("Local command stderr is unavailable".to_string()))?;

    let total_bytes = Arc::new(Mutex::new(0_u64));
    let truncated = Arc::new(AtomicBool::new(false));
    let stdout_capture = Arc::new(Mutex::new(String::new()));
    let stderr_capture = Arc::new(Mutex::new(String::new()));
    let cancel_requested = Arc::new(AtomicBool::new(false));
    let _cancel_thread = spawn_cancel_listener(cancel_requested.clone());

    let stdout_thread = spawn_stream_pump(
        stdout,
        true,
        request.max_output_bytes,
        total_bytes.clone(),
        truncated.clone(),
        stdout_capture,
    );
    let stderr_thread = spawn_stream_pump(
        stderr,
        false,
        request.max_output_bytes,
        total_bytes.clone(),
        truncated.clone(),
        stderr_capture,
    );

    let deadline = Instant::now() + Duration::from_millis(request.timeout_ms.max(1_000));
    let mut timed_out = false;
    loop {
        if cancel_requested.load(Ordering::SeqCst) {
            let _ = child.kill();
            let status = child.wait().ok();
            let _ = stdout_thread.join();
            let _ = stderr_thread.join();
            emit_event(&LocalExecWorkerEvent::Completed {
                exit_code: status.and_then(|item| item.code()),
                timed_out,
                truncated: truncated.load(Ordering::SeqCst),
                canceled: true,
            })?;
            return Ok(());
        }
        match child.try_wait() {
            Ok(Some(status)) => {
                let _ = stdout_thread.join();
                let _ = stderr_thread.join();
                emit_event(&LocalExecWorkerEvent::Completed {
                    exit_code: status.code(),
                    timed_out,
                    truncated: truncated.load(Ordering::SeqCst),
                    canceled: false,
                })?;
                return Ok(());
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    timed_out = true;
                    let _ = child.kill();
                    let status = child.wait().ok();
                    let _ = stdout_thread.join();
                    let _ = stderr_thread.join();
                    emit_event(&LocalExecWorkerEvent::Completed {
                        exit_code: status.and_then(|item| item.code()),
                        timed_out,
                        truncated: truncated.load(Ordering::SeqCst),
                        canceled: false,
                    })?;
                    return Ok(());
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(error) => {
                emit_event(&LocalExecWorkerEvent::Error {
                    message: format!("Poll local command status failed: {error}"),
                })?;
                return Err(AppError::Other(format!(
                    "Poll local command status failed: {error}"
                )));
            }
        }
    }
}

fn decode_request() -> Result<LocalExecWorkerRequest> {
    let encoded = std::env::var(AGENT_WORKER_REQUEST_ENV)
        .map_err(|_| AppError::InvalidArgumentRequired(AGENT_WORKER_REQUEST_ENV))?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .map_err(|error| AppError::InvalidPayload(format!("Decode worker request failed: {error}")))?;
    serde_json::from_slice::<LocalExecWorkerRequest>(&bytes)
        .map_err(|error| AppError::InvalidPayload(format!("Decode worker request json failed: {error}")))
}

fn emit_event(event: &LocalExecWorkerEvent) -> Result<()> {
    let raw = serde_json::to_string(event)
        .map_err(|error| AppError::Serialization(format!("Encode worker event failed: {error}")))?;
    let mut stdout = std::io::stdout().lock();
    writeln!(stdout, "{raw}")?;
    stdout.flush()?;
    Ok(())
}

fn spawn_stream_pump(
    pipe: impl Read + Send + 'static,
    stdout_stream: bool,
    max_output_bytes: u64,
    total_bytes: Arc<Mutex<u64>>,
    truncated: Arc<AtomicBool>,
    capture: Arc<Mutex<String>>,
) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(pipe);
        let mut buffer = [0_u8; 2048];
        loop {
            let bytes = match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(bytes) => bytes,
                Err(_) => break,
            };

            let mut allowed = bytes as u64;
            if let Ok(mut total) = total_bytes.lock() {
                if *total >= max_output_bytes {
                    truncated.store(true, Ordering::SeqCst);
                    allowed = 0;
                } else {
                    let remaining = max_output_bytes - *total;
                    if allowed > remaining {
                        allowed = remaining;
                        truncated.store(true, Ordering::SeqCst);
                    }
                    *total += allowed;
                }
            }

            if allowed == 0 {
                continue;
            }
            let chunk = String::from_utf8_lossy(&buffer[..allowed as usize]).to_string();
            if let Ok(mut output) = capture.lock() {
                output.push_str(&chunk);
            }
            let event = if stdout_stream {
                LocalExecWorkerEvent::Stdout { chunk }
            } else {
                LocalExecWorkerEvent::Stderr { chunk }
            };
            let _ = emit_event(&event);
        }
    })
}

fn spawn_cancel_listener(cancel_requested: Arc<AtomicBool>) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(std::io::stdin());
        let mut line = String::new();
        loop {
            line.clear();
            match reader.read_line(&mut line) {
                Ok(0) => break,
                Ok(_) => {
                    if line.trim().eq_ignore_ascii_case("cancel") {
                        cancel_requested.store(true, Ordering::SeqCst);
                        break;
                    }
                }
                Err(_) => break,
            }
        }
    })
}

struct ShellCommand<'a> {
    program: &'a str,
    args: Vec<&'a str>,
}

fn build_shell_command(command: &str) -> ShellCommand<'_> {
    if cfg!(target_os = "windows") {
        ShellCommand {
            program: "powershell",
            args: vec!["-NoProfile", "-Command", command],
        }
    } else {
        ShellCommand {
            program: "sh",
            args: vec!["-lc", command],
        }
    }
}
