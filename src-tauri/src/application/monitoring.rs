use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::errors::Result;
use crate::infrastructure::monitoring::{build_monitor_summary, SystemMonitor};
use crate::types::{MonitorSummarySnapshot, ProcessDetailPage, ProcessDetailStats, ProcessInfo, SystemInfoSnapshot};

#[derive(Clone)]
pub struct MonitoringApplicationService {
    monitor: SystemMonitor,
    registry: RuntimeSessionRegistry,
}

impl MonitoringApplicationService {
    #[must_use]
    pub fn new(monitor: SystemMonitor, registry: RuntimeSessionRegistry) -> Self {
        Self { monitor, registry }
    }

    pub async fn stop_session_monitoring(&self, session_id: &str) -> Result<()> {
        self.monitor.stop_session_monitoring(session_id).await
    }

    pub async fn kill_process(&self, session_id: &str, pid: u32) -> Result<bool> {
        let remote_exec = self.registry.remote_exec(session_id)?;
        self.monitor
            .kill_remote_process(remote_exec.as_ref(), pid)
            .await
    }

    pub async fn get_remote_summary(
        &self,
        session_id: &str,
    ) -> Result<MonitorSummarySnapshot> {
        let remote_exec = self.registry.remote_exec(session_id)?;
        let snapshot = self
            .monitor
            .get_remote_system_info(remote_exec.as_ref(), session_id)
            .await?;
        let processes = self
            .monitor
            .get_remote_process_list_basic(remote_exec.as_ref())
            .await?;
        Ok(build_monitor_summary(&snapshot, &processes))
    }

    pub async fn get_remote_system_info(
        &self,
        session_id: &str,
    ) -> Result<SystemInfoSnapshot> {
        let remote_exec = self.registry.remote_exec(session_id)?;
        self.monitor
            .get_remote_system_info(remote_exec.as_ref(), session_id)
            .await
    }

    pub async fn get_remote_process_detail(
        &self,
        session_id: &str,
        query: Option<&str>,
        sort_key: Option<&str>,
        sort_direction: Option<&str>,
        status_filter: Option<&str>,
        page: Option<u32>,
        page_size: Option<u32>,
    ) -> Result<ProcessDetailPage> {
        let remote_exec = self.registry.remote_exec(session_id)?;
        let mut processes = self.monitor.get_remote_process_list_basic(remote_exec.as_ref()).await?;
        sort_processes(
            &mut processes,
            sort_key.unwrap_or("cpu"),
            sort_direction.unwrap_or("desc"),
        );
        let mut detail_page = build_process_detail_page(
            &processes,
            query.unwrap_or(""),
            sort_key.unwrap_or("cpu"),
            sort_direction.unwrap_or("desc"),
            status_filter.unwrap_or("all"),
            page.unwrap_or(1),
            page_size.unwrap_or(20),
        );
        if !detail_page.rows.is_empty() {
            let pids = detail_page.rows.iter().map(|item| item.pid).collect::<Vec<_>>();
            let port_map = self
                .monitor
                .get_remote_process_ports_for_pids(remote_exec.as_ref(), &pids)
                .await?;
            for row in &mut detail_page.rows {
                row.ports = port_map.get(&row.pid).cloned().unwrap_or_default();
            }
        }
        Ok(detail_page)
    }

    pub fn get_local_system_info(&self) -> Result<SystemInfoSnapshot> {
        self.monitor.refresh_local()?;
        self.monitor.get_local_system_info()
    }
}

fn build_process_detail_page(
    processes: &[ProcessInfo],
    query: &str,
    sort_key: &str,
    sort_direction: &str,
    status_filter: &str,
    page: u32,
    page_size: u32,
) -> ProcessDetailPage {
    let normalized_query = query.trim().to_lowercase();
    let mut filtered = processes
        .iter()
        .filter(|process| match status_filter {
            "all" | "" => true,
            filter => process.status.eq_ignore_ascii_case(filter),
        })
        .filter(|process| {
            if normalized_query.is_empty() {
                return true;
            }

            process.name.to_lowercase().contains(&normalized_query)
                || process.command.to_lowercase().contains(&normalized_query)
                || process.pid.to_string().contains(&normalized_query)
        })
        .cloned()
        .collect::<Vec<_>>();

    sort_processes(&mut filtered, sort_key, sort_direction);

    let stats = build_process_detail_stats(&filtered);
    let total = filtered.len();
    let safe_page_size = page_size.max(1) as usize;
    let total_pages = total.max(1).div_ceil(safe_page_size);
    let requested_page = page.max(1) as usize;
    let clamped_page = requested_page.min(total_pages.max(1));
    let start = (clamped_page - 1) * safe_page_size;
    let end = (start + safe_page_size).min(total);
    let rows = if start >= total {
        Vec::new()
    } else {
        filtered[start..end].to_vec()
    };

    ProcessDetailPage {
        page: clamped_page as u32,
        page_size: page_size.max(1),
        total,
        query: query.to_string(),
        sort_key: sort_key.to_string(),
        sort_direction: sort_direction.to_string(),
        status_filter: status_filter.to_string(),
        stats,
        rows,
    }
}

fn build_process_detail_stats(processes: &[ProcessInfo]) -> ProcessDetailStats {
    let total = processes.len();
    let running = processes
        .iter()
        .filter(|process| process.status.eq_ignore_ascii_case("running"))
        .count();
    let sleeping = processes
        .iter()
        .filter(|process| process.status.eq_ignore_ascii_case("sleeping"))
        .count();
    let zombie = processes
        .iter()
        .filter(|process| process.status.eq_ignore_ascii_case("zombie"))
        .count();
    let cpu_hot = processes.iter().filter(|process| process.cpu_usage > 10.0).count();
    let memory_heavy = processes
        .iter()
        .filter(|process| process.memory > 256 * 1024 * 1024)
        .count();
    let total_memory = processes.iter().map(|process| process.memory).sum::<u64>();
    let avg_cpu = if total == 0 {
        0.0
    } else {
        processes.iter().map(|process| process.cpu_usage).sum::<f32>() / total as f32
    };

    ProcessDetailStats {
        running,
        sleeping,
        zombie,
        cpu_hot,
        memory_heavy,
        avg_cpu,
        total_memory,
    }
}

fn sort_processes(processes: &mut [ProcessInfo], sort_key: &str, sort_direction: &str) {
    let descending = !sort_direction.eq_ignore_ascii_case("asc");
    processes.sort_by(|left, right| {
        let ordering = match sort_key {
            "memory" => left.memory.cmp(&right.memory),
            "pid" => left.pid.cmp(&right.pid),
            "name" => left.name.to_lowercase().cmp(&right.name.to_lowercase()),
            _ => left
                .cpu_usage
                .partial_cmp(&right.cpu_usage)
                .unwrap_or(std::cmp::Ordering::Equal),
        };
        if descending {
            ordering.reverse()
        } else {
            ordering
        }
    });
}
