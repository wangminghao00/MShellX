use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, ExitStatus, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

use tokio::sync::mpsc;

use crate::desktop_worker::{
    DESKTOP_WORKER_ID_FLAG, DESKTOP_WORKER_MODE_FLAG, DESKTOP_WORKER_PROTOCOL_FLAG,
    DESKTOP_WORKER_SESSION_ID_FLAG,
};
use crate::errors::{AppError, Result};
use crate::utils;

use super::{
    encode_worker_envelope, DesktopWorkerEnvelope, DesktopWorkerEnvelopeDecoder,
    DesktopWorkerEnvelopeKind,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DesktopWorkerLaunchRequest {
    pub session_id: String,
    pub protocol: String,
    pub worker_id: Option<String>,
}

impl DesktopWorkerLaunchRequest {
    pub fn new(session_id: impl Into<String>, protocol: impl Into<String>) -> Self {
        Self {
            session_id: session_id.into(),
            protocol: protocol.into(),
            worker_id: None,
        }
    }

    #[must_use]
    pub fn with_worker_id(mut self, worker_id: impl Into<String>) -> Self {
        self.worker_id = Some(worker_id.into());
        self
    }

    #[must_use]
    pub fn command_args(&self, worker_id: &str) -> Vec<String> {
        vec![
            DESKTOP_WORKER_MODE_FLAG.to_string(),
            DESKTOP_WORKER_SESSION_ID_FLAG.to_string(),
            self.session_id.clone(),
            DESKTOP_WORKER_PROTOCOL_FLAG.to_string(),
            self.protocol.clone(),
            DESKTOP_WORKER_ID_FLAG.to_string(),
            worker_id.to_string(),
        ]
    }
}

pub struct DesktopWorkerChild {
    session_id: String,
    worker_id: String,
    child: Arc<Mutex<Child>>,
    stdin: Arc<Mutex<ChildStdin>>,
    envelopes: mpsc::UnboundedReceiver<std::result::Result<DesktopWorkerEnvelope, String>>,
}

impl DesktopWorkerChild {
    pub fn spawn_current_exe(request: DesktopWorkerLaunchRequest) -> Result<Self> {
        let worker_id = request.worker_id.clone().unwrap_or_else(utils::generate_id);
        let mut command = std::process::Command::new(std::env::current_exe()?);
        command.args(request.command_args(&worker_id));
        command.stdin(Stdio::piped());
        command.stdout(Stdio::piped());
        command.stderr(Stdio::piped());

        let mut child = command.spawn()?;
        let stdin = child.stdin.take().ok_or_else(|| {
            AppError::Other("Desktop worker child stdin pipe was not available".to_string())
        })?;
        let stdout = child.stdout.take().ok_or_else(|| {
            AppError::Other("Desktop worker child stdout pipe was not available".to_string())
        })?;
        let stderr = child.stderr.take().ok_or_else(|| {
            AppError::Other("Desktop worker child stderr pipe was not available".to_string())
        })?;

        let (tx, rx) = mpsc::unbounded_channel();
        spawn_worker_stdout_reader(stdout, tx.clone());
        spawn_worker_stderr_reader(stderr);

        Ok(Self {
            session_id: request.session_id,
            worker_id,
            child: Arc::new(Mutex::new(child)),
            stdin: Arc::new(Mutex::new(stdin)),
            envelopes: rx,
        })
    }

    #[must_use]
    pub fn session_id(&self) -> &str {
        &self.session_id
    }

    #[must_use]
    pub fn worker_id(&self) -> &str {
        &self.worker_id
    }

    pub fn send(&self, envelope: &DesktopWorkerEnvelope) -> Result<()> {
        let framed = encode_worker_envelope(envelope)
            .map_err(|error| AppError::Other(format!("Desktop worker encode failed: {error:?}")))?;
        let mut stdin = self
            .stdin
            .lock()
            .map_err(|_| AppError::Other("Desktop worker stdin lock poisoned".to_string()))?;
        stdin.write_all(&framed)?;
        stdin.flush()?;
        Ok(())
    }

    pub fn request_health(&self) -> Result<()> {
        self.send(&DesktopWorkerEnvelope::new(
            DesktopWorkerEnvelopeKind::Health,
            self.session_id.clone(),
        ))
    }

    pub fn close_session(&self) -> Result<()> {
        self.send(
            &DesktopWorkerEnvelope::new(
                DesktopWorkerEnvelopeKind::CloseSession,
                self.session_id.clone(),
            )
            .with_message("supervisor requested shutdown"),
        )
    }

    pub async fn recv(&mut self) -> Option<std::result::Result<DesktopWorkerEnvelope, String>> {
        self.envelopes.recv().await
    }

    pub fn try_recv(&mut self) -> Option<std::result::Result<DesktopWorkerEnvelope, String>> {
        self.envelopes.try_recv().ok()
    }

    pub fn try_wait(&self) -> Result<Option<ExitStatus>> {
        let mut child = self
            .child
            .lock()
            .map_err(|_| AppError::Other("Desktop worker child lock poisoned".to_string()))?;
        child.try_wait().map_err(Into::into)
    }

    pub fn kill(&self) -> Result<()> {
        let mut child = self
            .child
            .lock()
            .map_err(|_| AppError::Other("Desktop worker child lock poisoned".to_string()))?;
        child.kill().map_err(Into::into)
    }
}

fn spawn_worker_stdout_reader(
    mut stdout: impl Read + Send + 'static,
    tx: mpsc::UnboundedSender<std::result::Result<DesktopWorkerEnvelope, String>>,
) {
    thread::spawn(move || {
        let mut decoder = DesktopWorkerEnvelopeDecoder::default();
        let mut buffer = [0_u8; 8192];

        loop {
            match stdout.read(&mut buffer) {
                Ok(0) => return,
                Ok(bytes_read) => {
                    decoder.push_bytes(&buffer[..bytes_read]);
                    loop {
                        match decoder.next_envelope() {
                            Ok(Some(envelope)) => {
                                if tx.send(Ok(envelope)).is_err() {
                                    return;
                                }
                            }
                            Ok(None) => break,
                            Err(error) => {
                                let _ = tx.send(Err(format!(
                                    "Desktop worker stdout decode failed: {error:?}"
                                )));
                                return;
                            }
                        }
                    }
                }
                Err(error) => {
                    let _ = tx.send(Err(format!("Desktop worker stdout read failed: {error}")));
                    return;
                }
            }
        }
    });
}

fn spawn_worker_stderr_reader(stderr: impl Read + Send + 'static) {
    thread::spawn(move || {
        let reader = BufReader::new(stderr);
        for line in reader.lines() {
            match line {
                Ok(line) => eprintln!("[mshellx:desktop-worker] {line}"),
                Err(_) => return,
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::DesktopWorkerLaunchRequest;
    use crate::desktop_worker::{
        DESKTOP_WORKER_ID_FLAG, DESKTOP_WORKER_MODE_FLAG, DESKTOP_WORKER_PROTOCOL_FLAG,
        DESKTOP_WORKER_SESSION_ID_FLAG,
    };

    #[test]
    fn launch_request_builds_stable_worker_command_args() {
        let request =
            DesktopWorkerLaunchRequest::new("session-a", "vnc").with_worker_id("worker-a");

        let args = request.command_args("worker-a");

        assert_eq!(
            args,
            vec![
                DESKTOP_WORKER_MODE_FLAG.to_string(),
                DESKTOP_WORKER_SESSION_ID_FLAG.to_string(),
                "session-a".to_string(),
                DESKTOP_WORKER_PROTOCOL_FLAG.to_string(),
                "vnc".to_string(),
                DESKTOP_WORKER_ID_FLAG.to_string(),
                "worker-a".to_string(),
            ]
        );
    }
}
