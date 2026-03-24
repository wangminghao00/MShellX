use std::io::{self, Write};
use std::sync::mpsc;

use crate::protocols::shared::desktop::{encode_worker_envelope, DesktopWorkerEnvelope};

pub(super) fn write_worker_stream(
    outgoing_rx: mpsc::Receiver<DesktopWorkerEnvelope>,
) -> std::result::Result<(), String> {
    let stdout = io::stdout();
    let mut stdout = stdout.lock();
    while let Ok(envelope) = outgoing_rx.recv() {
        let framed = encode_worker_envelope(&envelope)
            .map_err(|error| format!("Desktop worker encode failed: {error:?}"))?;
        stdout
            .write_all(&framed)
            .map_err(|error| format!("Desktop worker stdout write failed: {error}"))?;
        stdout
            .flush()
            .map_err(|error| format!("Desktop worker stdout flush failed: {error}"))?;
    }
    Ok(())
}
