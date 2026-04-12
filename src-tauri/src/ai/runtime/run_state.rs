use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use dashmap::DashMap;
use tokio::process::Child;
use tokio::sync::oneshot;
use tokio::sync::Mutex as AsyncMutex;

use crate::ai::models::PageActionResultDto;

#[derive(Debug, Default)]
struct RunEntry {
    canceled: AtomicBool,
    last_seq: AtomicU64,
    process: Mutex<Option<Arc<AsyncMutex<Child>>>>,
    pending_actions: Mutex<HashMap<String, oneshot::Sender<PageActionResultDto>>>,
}

#[derive(Clone, Default)]
pub struct RunRegistry {
    inner: Arc<DashMap<String, Arc<RunEntry>>>,
}

impl RunRegistry {
    pub fn ensure(&self, run_id: &str) {
        self.inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
    }

    pub fn attach_process(&self, run_id: &str, child: Arc<AsyncMutex<Child>>) {
        let entry = self
            .inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
        if let Ok(mut slot) = entry.process.lock() {
            *slot = Some(child);
        };
    }

    pub fn clear_process(&self, run_id: &str) {
        if let Some(entry) = self.inner.get(run_id) {
            if let Ok(mut slot) = entry.process.lock() {
                *slot = None;
            };
            if let Ok(mut pending) = entry.pending_actions.lock() {
                pending.clear();
            }
        }
    }

    pub fn cancel(&self, run_id: &str) {
        let entry = self
            .inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
        entry.canceled.store(true, Ordering::SeqCst);
        let child = entry.process.lock().ok().and_then(|slot| slot.clone());
        if let Some(child) = child {
            spawn_kill_task(child);
        }
    }

    pub fn cancel_all(&self) {
        let run_ids = self
            .inner
            .iter()
            .map(|entry| entry.key().clone())
            .collect::<Vec<_>>();
        for run_id in run_ids {
            self.cancel(&run_id);
        }
    }

    pub fn is_canceled(&self, run_id: &str) -> bool {
        self.inner
            .get(run_id)
            .is_some_and(|entry| entry.canceled.load(Ordering::SeqCst))
    }

    pub fn set_last_seq(&self, run_id: &str, seq: u64) {
        let entry = self
            .inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
        entry.last_seq.fetch_max(seq, Ordering::SeqCst);
    }

    pub fn register_action_waiter(
        &self,
        run_id: &str,
        action_id: &str,
    ) -> oneshot::Receiver<PageActionResultDto> {
        let entry = self
            .inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
        let (tx, rx) = oneshot::channel();
        if let Ok(mut pending) = entry.pending_actions.lock() {
            pending.insert(action_id.to_string(), tx);
        }
        rx
    }

    pub fn submit_action_result(&self, run_id: &str, result: PageActionResultDto) -> bool {
        let Some(entry) = self.inner.get(run_id) else {
            return false;
        };
        let sender = entry
            .pending_actions
            .lock()
            .ok()
            .and_then(|mut pending| pending.remove(&result.action_id));
        if let Some(sender) = sender {
            let _ = sender.send(result);
            true
        } else {
            false
        }
    }

    pub fn last_seq(&self, run_id: &str) -> u64 {
        self.inner
            .get(run_id)
            .map(|entry| entry.last_seq.load(Ordering::SeqCst))
            .unwrap_or(0)
    }
}

fn spawn_kill_task(child: Arc<AsyncMutex<Child>>) {
    if let Ok(handle) = tokio::runtime::Handle::try_current() {
        handle.spawn(async move {
            let mut child = child.lock().await;
            let _ = child.start_kill();
            let _ = child.wait().await;
        });
        return;
    }

    let _ = std::thread::Builder::new()
        .name("ai-run-cancel-kill".to_string())
        .spawn(move || {
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build();
            if let Ok(runtime) = runtime {
                runtime.block_on(async move {
                    let mut child = child.lock().await;
                    let _ = child.start_kill();
                    let _ = child.wait().await;
                });
            }
        });
}

#[cfg(test)]
mod tests {
    use std::process::Stdio;
    use std::sync::Arc;
    use std::time::{Duration, Instant};

    use tokio::process::Command;
    use tokio::sync::Mutex as AsyncMutex;

    use super::RunRegistry;

    #[test]
    fn cancel_attached_process_without_runtime_does_not_panic() {
        let runs = RunRegistry::default();
        let mut command = long_running_command();
        command.stdin(Stdio::null());
        command.stdout(Stdio::null());
        command.stderr(Stdio::null());

        let child = command
            .spawn()
            .expect("spawn long-running process for cancel test");
        let child = Arc::new(AsyncMutex::new(child));
        runs.attach_process("run-cancel-test", child.clone());

        runs.cancel("run-cancel-test");
        assert!(runs.is_canceled("run-cancel-test"));

        let deadline = Instant::now() + Duration::from_secs(3);
        loop {
            if Instant::now() >= deadline {
                panic!("attached child process was not terminated after cancel");
            }
            if let Ok(mut guard) = child.try_lock() {
                if guard.try_wait().ok().flatten().is_some() {
                    break;
                }
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    #[cfg(windows)]
    fn long_running_command() -> Command {
        let mut command = Command::new("cmd");
        command.arg("/C");
        command.arg("ping -n 30 127.0.0.1 > NUL");
        command
    }

    #[cfg(not(windows))]
    fn long_running_command() -> Command {
        let mut command = Command::new("sh");
        command.arg("-c");
        command.arg("sleep 30");
        command
    }
}
