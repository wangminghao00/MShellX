use crate::core::runtime_session::{RemoteExecPort, RemoteExecResult};
use crate::errors::{AppError, Result};
use crate::types::{
    DiskSummary, MonitorSummarySnapshot, NetworkAggregate, ProcessInfo, ProcessPreview,
    SystemInfoSnapshot,
};

use super::parse::{
    parse_remote_process_list, parse_remote_process_list_windows, parse_remote_process_ports,
    parse_remote_process_ports_windows, parse_remote_system_info, parse_remote_system_info_windows,
};
use super::{
    RemoteHostFlavor, SystemMonitor, REMOTE_KILL_PROCESS_COMMAND_WINDOWS_PREFIX,
    REMOTE_PROCESS_LIST_COMMAND_UNIX, REMOTE_PROCESS_LIST_COMMAND_WINDOWS,
    REMOTE_PROCESS_PORT_COMMAND_UNIX, REMOTE_PROCESS_PORT_COMMAND_WINDOWS,
    REMOTE_SYSTEM_INFO_COMMAND_UNIX, REMOTE_SYSTEM_INFO_COMMAND_WINDOWS,
};

const SUMMARY_TOP_PROCESS_LIMIT: usize = 4;

impl SystemMonitor {
    pub async fn get_remote_system_info(
        &self,
        remote_exec: &dyn RemoteExecPort,
        session_id: &str,
    ) -> Result<SystemInfoSnapshot> {
        let (raw, flavor) = self
            .exec_remote_monitor_command(
                remote_exec,
                session_id,
                REMOTE_SYSTEM_INFO_COMMAND_UNIX,
                REMOTE_SYSTEM_INFO_COMMAND_WINDOWS,
            )
            .await?;
        match flavor {
            RemoteHostFlavor::UnixLike => {
                parse_remote_system_info(&self.remote_cpu_snapshots, session_id, &raw.stdout)
            }
            RemoteHostFlavor::Windows => parse_remote_system_info_windows(&raw.stdout),
        }
    }

    pub async fn get_remote_process_list(
        &self,
        remote_exec: &dyn RemoteExecPort,
        session_id: &str,
    ) -> Result<Vec<ProcessInfo>> {
        let mut processes = self
            .get_remote_process_list_basic(remote_exec, session_id)
            .await?;
        let pids = processes
            .iter()
            .map(|process| process.pid)
            .collect::<Vec<_>>();
        let port_map = self
            .get_remote_process_ports_for_pids(remote_exec, session_id, &pids)
            .await?;
        for process in &mut processes {
            if let Some(ports) = port_map.get(&process.pid) {
                process.ports = ports.clone();
            }
        }
        Ok(processes)
    }

    pub async fn get_remote_process_list_basic(
        &self,
        remote_exec: &dyn RemoteExecPort,
        session_id: &str,
    ) -> Result<Vec<ProcessInfo>> {
        let (raw, flavor) = self
            .exec_remote_monitor_command(
                remote_exec,
                session_id,
                REMOTE_PROCESS_LIST_COMMAND_UNIX,
                REMOTE_PROCESS_LIST_COMMAND_WINDOWS,
            )
            .await?;
        let mut processes = match flavor {
            RemoteHostFlavor::UnixLike => parse_remote_process_list(&raw.stdout)?,
            RemoteHostFlavor::Windows => parse_remote_process_list_windows(&raw.stdout)?,
        };
        for process in &mut processes {
            process.ports.clear();
        }
        Ok(processes)
    }

    pub async fn get_remote_process_ports_for_pids(
        &self,
        remote_exec: &dyn RemoteExecPort,
        session_id: &str,
        pids: &[u32],
    ) -> Result<std::collections::HashMap<u32, Vec<u16>>> {
        if pids.is_empty() {
            return Ok(std::collections::HashMap::new());
        }

        let port_map = match self
            .exec_remote_monitor_command(
                remote_exec,
                session_id,
                REMOTE_PROCESS_PORT_COMMAND_UNIX,
                REMOTE_PROCESS_PORT_COMMAND_WINDOWS,
            )
            .await
        {
            Ok((result, RemoteHostFlavor::UnixLike)) => parse_remote_process_ports(&result.stdout),
            Ok((result, RemoteHostFlavor::Windows)) => {
                parse_remote_process_ports_windows(&result.stdout)
            }
            Err(_) => std::collections::HashMap::new(),
        };
        let allowed = pids
            .iter()
            .copied()
            .collect::<std::collections::HashSet<_>>();
        Ok(port_map
            .into_iter()
            .filter(|(pid, _)| allowed.contains(pid))
            .collect())
    }

    pub async fn kill_remote_process(
        &self,
        remote_exec: &dyn RemoteExecPort,
        session_id: &str,
        pid: u32,
    ) -> Result<bool> {
        let unix_command =
            format!("sh -lc 'kill -9 {pid} >/dev/null 2>&1 && echo ok || echo fail'");
        let windows_command = format!(
            r#"{REMOTE_KILL_PROCESS_COMMAND_WINDOWS_PREFIX}"try {{ Stop-Process -Id {pid} -Force -ErrorAction Stop; 'ok' }} catch {{ 'fail' }}""#
        );
        let output = self
            .exec_remote_monitor_command(remote_exec, session_id, &unix_command, &windows_command)
            .await?
            .0;
        Ok(output.stdout.trim() == "ok")
    }

    async fn exec_remote_monitor_command(
        &self,
        remote_exec: &dyn RemoteExecPort,
        session_id: &str,
        unix_command: &str,
        windows_command: &str,
    ) -> Result<(RemoteExecResult, RemoteHostFlavor)> {
        let preferred = self
            .remote_host_flavors
            .get(session_id)
            .map(|entry| *entry.value());

        let attempts = match preferred {
            Some(RemoteHostFlavor::Windows) => [
                (RemoteHostFlavor::Windows, windows_command),
                (RemoteHostFlavor::UnixLike, unix_command),
            ],
            _ => [
                (RemoteHostFlavor::UnixLike, unix_command),
                (RemoteHostFlavor::Windows, windows_command),
            ],
        };

        let mut last_error: Option<AppError> = None;
        for (flavor, command) in attempts {
            match remote_exec.exec_with_status(command).await {
                Ok(result) => match ensure_exec_success(result) {
                    Ok(result) => {
                        self.remote_host_flavors
                            .insert(session_id.to_string(), flavor);
                        return Ok((result, flavor));
                    }
                    Err(error) => {
                        last_error = Some(error);
                    }
                },
                Err(error) => {
                    last_error = Some(error);
                }
            }
        }

        Err(last_error.unwrap_or_else(|| {
            AppError::Other("Remote monitor command failed on all platform adapters".to_string())
        }))
    }
}

fn ensure_exec_success(
    result: crate::core::runtime_session::RemoteExecResult,
) -> Result<crate::core::runtime_session::RemoteExecResult> {
    if result.exit_code.unwrap_or_default() == 0 {
        return Ok(result);
    }
    let detail = if result.stderr.trim().is_empty() {
        result.combined.trim().to_string()
    } else {
        result.stderr.trim().to_string()
    };
    Err(AppError::Other(format!(
        "Remote command failed (exit={}): {}",
        result.exit_code.unwrap_or(-1),
        detail
    )))
}

pub fn build_monitor_summary(
    snapshot: &SystemInfoSnapshot,
    processes: &[ProcessInfo],
) -> MonitorSummarySnapshot {
    let network = snapshot.network.iter().fold(
        NetworkAggregate {
            received: 0,
            transmitted: 0,
            packets_received: 0,
            packets_transmitted: 0,
        },
        |mut aggregate, item| {
            aggregate.received += item.received;
            aggregate.transmitted += item.transmitted;
            aggregate.packets_received += item.packets_received;
            aggregate.packets_transmitted += item.packets_transmitted;
            aggregate
        },
    );

    let mut sorted_processes = processes
        .iter()
        .filter(|process| !process.name.trim().is_empty() || !process.command.trim().is_empty())
        .collect::<Vec<_>>();
    sorted_processes.sort_by(|left, right| {
        right
            .cpu_usage
            .partial_cmp(&left.cpu_usage)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| right.memory.cmp(&left.memory))
            .then_with(|| left.pid.cmp(&right.pid))
    });

    let top_processes = sorted_processes
        .into_iter()
        .take(SUMMARY_TOP_PROCESS_LIMIT)
        .map(|process| ProcessPreview {
            pid: process.pid,
            name: process.name.clone(),
            command: process.command.clone(),
            cpu_usage: process.cpu_usage,
            memory: process.memory,
            status: process.status.clone(),
        })
        .collect::<Vec<_>>();

    MonitorSummarySnapshot {
        hostname: snapshot.hostname.clone(),
        os_name: snapshot.os_name.clone(),
        kernel_version: snapshot.kernel_version.clone(),
        architecture: snapshot.architecture.clone(),
        cpu: snapshot.cpu.clone(),
        memory: snapshot.memory.clone(),
        disks: snapshot
            .disks
            .iter()
            .map(|disk| DiskSummary {
                mount_point: disk.mount_point.clone(),
                total: disk.total,
                available: disk.available,
            })
            .collect(),
        network,
        uptime: snapshot.uptime,
        load_average: snapshot.load_average.clone(),
        top_processes,
    }
}
