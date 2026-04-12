use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};

use russh::Pty;
use tokio::sync::mpsc;

use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;

use super::encoding::{decode_bytes, encode_text};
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
    realtime: WebSocketService,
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
    if let Some(locale) = locale_for_terminal_encoding(terminal_encoding.as_str()) {
        let _ = channel.set_env(false, "LANG", locale).await;
        let _ = channel.set_env(false, "LC_CTYPE", locale).await;
    }

    channel
        .request_shell(true)
        .await
        .map_err(|error| AppError::SshPty(format!("Open shell failed - {error}")))?;

    for mut command in
        bootstrap_shell_commands(terminal_encoding.as_str(), startup_command.as_str())
    {
        if !command.ends_with('\n') {
            command.push('\n');
        }
        let encoded_command = encode_text(&command, Some(terminal_encoding.as_str()));
        channel
            .data(encoded_command.as_slice())
            .await
            .map_err(|error| AppError::Ssh(format!("Send startup command failed - {error}")))?;
    }

    let (input_tx, mut input_rx) = mpsc::unbounded_channel();
    let alive = Arc::new(AtomicBool::new(true));
    let task_alive = alive.clone();

    tokio::spawn(async move {
        emit_shell_event(&realtime, &session_id, "lifecycle", "connected");

        let mut channel = channel;
        let encoding = terminal_encoding.clone();
        loop {
            tokio::select! {
                command = input_rx.recv() => match command {
                    Some(ShellCommand::Input(data)) => {
                        let encoded_data = encode_text(&data, Some(encoding.as_str()));
                        if let Err(error) = channel.data(encoded_data.as_slice()).await {
                            emit_shell_event(&realtime, &session_id, "stderr", &format!("Write shell input failed - {error}"));
                            break;
                        }
                    }
                    Some(ShellCommand::Resize(rows, cols)) => {
                        if let Err(error) = channel.window_change(u32::from(cols), u32::from(rows), 0, 0).await {
                            emit_shell_event(&realtime, &session_id, "stderr", &format!("Resize PTY failed - {error}"));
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
                        emit_shell_event(&realtime, &session_id, "stdout", &text);
                    }
                    Some(russh::ChannelMsg::ExtendedData { data, .. }) => {
                        let text = decode_bytes(&data, Some(encoding.as_str()));
                        emit_shell_event(&realtime, &session_id, "stderr", &text);
                    }
                    Some(russh::ChannelMsg::Eof) | Some(russh::ChannelMsg::Close) | None => {
                        break;
                    }
                    _ => {}
                }
            }
        }

        task_alive.store(false, Ordering::SeqCst);
        emit_shell_event(&realtime, &session_id, "lifecycle", "disconnected");
    });

    Ok(ShellRuntime { input_tx, alive })
}

fn locale_for_terminal_encoding(encoding: &str) -> Option<&'static str> {
    match encoding.trim().to_ascii_lowercase().as_str() {
        "gbk" => Some("zh_CN.GBK"),
        "gb18030" => Some("zh_CN.GB18030"),
        "latin1" | "iso-8859-1" => Some("en_US.ISO-8859-1"),
        _ => None,
    }
}

fn bootstrap_shell_commands(terminal_encoding: &str, startup_command: &str) -> Vec<String> {
    let mut commands = Vec::with_capacity(2);
    if let Some(locale) = locale_for_terminal_encoding(terminal_encoding) {
        commands.push(format!("export LANG={locale} LC_CTYPE={locale}"));
    }
    let startup = startup_command.trim();
    if !startup.is_empty() {
        commands.push(startup.to_string());
    }
    commands
}

pub(crate) fn emit_shell_event(
    realtime: &WebSocketService,
    session_id: &str,
    kind: &'static str,
    data: &str,
) {
    realtime.broadcast_terminal_event(session_id, kind, data);
}

#[cfg(test)]
mod tests {
    use super::{bootstrap_shell_commands, locale_for_terminal_encoding};

    #[test]
    fn locale_for_terminal_encoding_maps_supported_legacy_encodings() {
        assert_eq!(locale_for_terminal_encoding("gbk"), Some("zh_CN.GBK"));
        assert_eq!(
            locale_for_terminal_encoding("gb18030"),
            Some("zh_CN.GB18030")
        );
        assert_eq!(
            locale_for_terminal_encoding("latin1"),
            Some("en_US.ISO-8859-1")
        );
    }

    #[test]
    fn locale_for_terminal_encoding_ignores_utf8_and_unknown_values() {
        assert_eq!(locale_for_terminal_encoding("utf-8"), None);
        assert_eq!(locale_for_terminal_encoding("unknown"), None);
    }

    #[test]
    fn bootstrap_shell_commands_injects_locale_export_for_gbk() {
        let commands = bootstrap_shell_commands("gbk", "echo ready");
        assert_eq!(commands.len(), 2);
        assert_eq!(commands[0], "export LANG=zh_CN.GBK LC_CTYPE=zh_CN.GBK");
        assert_eq!(commands[1], "echo ready");
    }

    #[test]
    fn bootstrap_shell_commands_keeps_startup_only_for_utf8() {
        let commands = bootstrap_shell_commands("utf-8", "echo ready");
        assert_eq!(commands, vec!["echo ready"]);
    }
}
