use crate::core::runtime_session::RemoteExecPort;
use crate::errors::{AppError, Result};
use crate::types::{
    DiskSummary, MonitorSummarySnapshot, NetworkAggregate, ProcessInfo, ProcessPreview,
    SystemInfoSnapshot,
};

use super::parse::{
    parse_remote_process_list, parse_remote_process_ports, parse_remote_system_info,
};
use super::{
    SystemMonitor, REMOTE_PROCESS_LIST_COMMAND, REMOTE_PROCESS_PORT_COMMAND,
    REMOTE_SYSTEM_INFO_COMMAND,
};

const SUMMARY_TOP_PROCESS_LIMIT: usize = 4;

impl SystemMonitor {
    pub async fn get_remote_system_info(
        &self,
        remote_exec: &dyn RemoteExecPort,
        session_id: &str,
    ) -> Result<SystemInfoSnapshot> {
        let raw = ensure_exec_success(
            remote_exec
                .exec_with_status(REMOTE_SYSTEM_INFO_COMMAND)
                .await?,
        )?;
        parse_remote_system_info(&self.remote_cpu_snapshots, session_id, &raw.stdout)
    }

    pub async fn get_remote_process_list(
        &self,
        remote_exec: &dyn RemoteExecPort,
        _session_id: &str,
    ) -> Result<Vec<ProcessInfo>> {
        let mut processes = self.get_remote_process_list_basic(remote_exec).await?;
        let pids = processes
            .iter()
            .map(|process| process.pid)
            .collect::<Vec<_>>();
        let port_map = self
            .get_remote_process_ports_for_pids(remote_exec, &pids)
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
    ) -> Result<Vec<ProcessInfo>> {
        let raw = ensure_exec_success(
            remote_exec
                .exec_with_status(REMOTE_PROCESS_LIST_COMMAND)
                .await?,
        )?;
        let mut processes = parse_remote_process_list(&raw.stdout)?;
        for process in &mut processes {
            process.ports.clear();
        }
        Ok(processes)
    }

    pub async fn get_remote_process_ports_for_pids(
        &self,
        remote_exec: &dyn RemoteExecPort,
        pids: &[u32],
    ) -> Result<std::collections::HashMap<u32, Vec<u16>>> {
        if pids.is_empty() {
            return Ok(std::collections::HashMap::new());
        }

        let ports_raw = remote_exec
            .exec_with_status(REMOTE_PROCESS_PORT_COMMAND)
            .await
            .map(|result| result.stdout)
            .unwrap_or_default();
        let port_map = parse_remote_process_ports(&ports_raw);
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
        pid: u32,
    ) -> Result<bool> {
        let command = format!("sh -lc 'kill -9 {pid} >/dev/null 2>&1 && echo ok || echo fail'");
        let output = ensure_exec_success(remote_exec.exec_with_status(&command).await?)?;
        Ok(output.stdout.trim() == "ok")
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
