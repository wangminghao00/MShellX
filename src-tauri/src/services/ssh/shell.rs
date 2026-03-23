use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};

use russh::Pty;
use tokio::sync::mpsc;

use crate::errors::{AppError, Result};
use crate::infrastructure::runtime_events::RuntimeEventService;

use super::encoding::decode_bytes;
use super::runtime::{SharedClientHandle, ShellRuntime};
use super::types::ShellCommand;

pub(crate) async fn start_shell(
    session_id: String,
    handle: SharedClientHandle,
    rows: u16,
    cols: u16,
    terminal_type: String,
    startup_command: String,
    terminal_encoding: String,
    runtime_events: RuntimeEventService,
) -> Result<ShellRuntime> {
    let channel = {
        let guard = handle.lock().await;
        guard
            .channel_open_session()
            .await
            .map_err(|error| AppError::Ssh(format!("Open shell channel failed - {error}")))?
    };

    channel
        .request_pty(
            true,
            terminal_type.trim(),
            u32::from(cols),
            u32::from(rows),
            0,
            0,
            &[(Pty::ECHO, 1)],
        )
        .await
        .map_err(|error| AppError::SshPty(format!("Request PTY failed - {error}")))?;

    let _ = channel.set_env(false, "PROMPT_COMMAND", "").await;
    let _ = channel.set_env(false, "PS1", "\\u@\\h:\\w\\$ ").await;

    channel
        .request_shell(true)
        .await
        .map_err(|error| AppError::SshPty(format!("Open shell failed - {error}")))?;

    if !startup_command.trim().is_empty() {
        let mut command = startup_command.trim().to_string();
        if !command.ends_with('\n') {
            command.push('\n');
        }
        channel
            .data(command.as_bytes())
            .await
            .map_err(|error| AppError::Ssh(format!("Send startup command failed - {error}")))?;
    }

    let (input_tx, mut input_rx) = mpsc::unbounded_channel();
    let alive = Arc::new(AtomicBool::new(true));
    let task_alive = alive.clone();

    tokio::spawn(async move {
        emit_shell_event(&runtime_events, &session_id, "status", "connected");

        let mut channel = channel;
        let encoding = terminal_encoding.clone();
        loop {
            tokio::select! {
                command = input_rx.recv() => match command {
                    Some(ShellCommand::Input(data)) => {
                        if let Err(error) = channel.data(data.as_bytes()).await {
                            emit_shell_event(&runtime_events, &session_id, "error", &format!("Write shell input failed - {error}"));
                            break;
                        }
                    }
                    Some(ShellCommand::Resize(rows, cols)) => {
                        if let Err(error) = channel.window_change(u32::from(cols), u32::from(rows), 0, 0).await {
                            emit_shell_event(&runtime_events, &session_id, "error", &format!("Resize PTY failed - {error}"));
                            break;
                        }
                    }
                    Some(ShellCommand::Close) | None => {
                        let _ = channel.close().await;
                        break;
                    }
                },
                message = channel.wait() => match message {
                    Some(russh::ChannelMsg::Data { data }) => {
                        let text = decode_bytes(&data, Some(encoding.as_str()));
                        emit_shell_event(&runtime_events, &session_id, "output", &text);
                    }
                    Some(russh::ChannelMsg::ExtendedData { data, .. }) => {
                        let text = decode_bytes(&data, Some(encoding.as_str()));
                        emit_shell_event(&runtime_events, &session_id, "error", &text);
                    }
                    Some(russh::ChannelMsg::Eof) | Some(russh::ChannelMsg::Close) | None => {
                        break;
                    }
                    _ => {}
                }
            }
        }

        task_alive.store(false, Ordering::SeqCst);
        emit_shell_event(&runtime_events, &session_id, "status", "closed");
    });

    Ok(ShellRuntime { input_tx, alive })
}

pub(crate) fn emit_shell_event(
    runtime_events: &RuntimeEventService,
    session_id: &str,
    kind: &'static str,
    data: &str,
) {
    runtime_events.broadcast_terminal_event(session_id, kind, data);
}



