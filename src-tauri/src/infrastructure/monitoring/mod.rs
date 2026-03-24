mod parse;
mod remote;
mod workers;

use std::sync::{Arc, Mutex};

use dashmap::DashMap;
use sysinfo::{Disks, Networks, System};
use tokio::sync::watch;

use crate::errors::{AppError, Result};
use crate::types::{CpuInfo, DiskInfo, MemoryInfo, NetworkInfo, SystemInfoSnapshot};

use self::parse::CpuSnapshot;
pub(crate) use self::remote::build_monitor_summary;

pub(super) const REMOTE_SYSTEM_INFO_COMMAND: &str = r#"sh -lc 'echo "__MSHELLX_HOST__"; hostname 2>/dev/null || echo unknown; echo "__MSHELLX_OS__"; (grep PRETTY_NAME /etc/os-release 2>/dev/null | cut -d= -f2-) || uname -s; echo "__MSHELLX_KERNEL__"; uname -r 2>/dev/null || echo unknown; echo "__MSHELLX_ARCH__"; uname -m 2>/dev/null || echo unknown; echo "__MSHELLX_CPU__"; cat /proc/stat; echo "__MSHELLX_MEM__"; cat /proc/meminfo; echo "__MSHELLX_UPTIME__"; cat /proc/uptime; echo "__MSHELLX_LOAD__"; cat /proc/loadavg; echo "__MSHELLX_FREQ__"; grep -m1 "^cpu MHz" /proc/cpuinfo 2>/dev/null || true; echo "__MSHELLX_DISKS__"; df -kP -T 2>/dev/null; echo "__MSHELLX_NET__"; cat /proc/net/dev; echo "__MSHELLX_IO__"; cat /proc/diskstats'"#;
pub(super) const REMOTE_PROCESS_LIST_COMMAND: &str =
    "sh -lc 'ps -eo pid=,%cpu=,rss=,stat=,comm=,args= --sort=-%cpu'";
pub(super) const REMOTE_PROCESS_PORT_COMMAND: &str = "sh -lc 'ss -ltnp 2>/dev/null'";

#[derive(Clone)]
pub struct SystemMonitor {
    system: Arc<Mutex<System>>,
    disks: Arc<Mutex<Disks>>,
    networks: Arc<Mutex<Networks>>,
    process_workers: Arc<DashMap<String, watch::Sender<bool>>>,
    system_info_workers: Arc<DashMap<String, watch::Sender<bool>>>,
    remote_cpu_snapshots: Arc<DashMap<String, CpuSnapshot>>,
}

impl SystemMonitor {
    #[must_use]
    pub fn new() -> Self {
        let mut system = System::new_all();
        system.refresh_all();

        let mut disks = Disks::new_with_refreshed_list();
        disks.refresh(true);

        let mut networks = Networks::new_with_refreshed_list();
        networks.refresh(true);

        Self {
            system: Arc::new(Mutex::new(system)),
            disks: Arc::new(Mutex::new(disks)),
            networks: Arc::new(Mutex::new(networks)),
            process_workers: Arc::new(DashMap::new()),
            system_info_workers: Arc::new(DashMap::new()),
            remote_cpu_snapshots: Arc::new(DashMap::new()),
        }
    }

    pub fn refresh_local(&self) -> Result<()> {
        self.system
            .lock()
            .map_err(|_| AppError::Other("Acquire system monitor lock failed".into()))?
            .refresh_all();
        self.disks
            .lock()
            .map_err(|_| AppError::Other("Acquire disks monitor lock failed".into()))?
            .refresh(true);
        self.networks
            .lock()
            .map_err(|_| AppError::Other("Acquire networks monitor lock failed".into()))?
            .refresh(true);
        Ok(())
    }

    pub fn get_local_system_info(&self) -> Result<SystemInfoSnapshot> {
        let system = self
            .system
            .lock()
            .map_err(|_| AppError::Other("Acquire system monitor lock failed".into()))?;
        let disks = self
            .disks
            .lock()
            .map_err(|_| AppError::Other("Acquire disks monitor lock failed".into()))?;
        let networks = self
            .networks
            .lock()
            .map_err(|_| AppError::Other("Acquire networks monitor lock failed".into()))?;

        let cpus = system.cpus();
        let cpu = CpuInfo {
            usage: system.global_cpu_usage(),
            cores: cpus.iter().map(|item| item.cpu_usage()).collect(),
            frequency: cpus.first().map(|item| item.frequency()).unwrap_or(0),
        };

        let memory = MemoryInfo {
            total: system.total_memory(),
            used: system.used_memory(),
            available: system.available_memory(),
            swap_total: system.total_swap(),
            swap_used: system.used_swap(),
        };

        let disks = disks
            .iter()
            .map(|disk| DiskInfo {
                name: disk.name().to_string_lossy().to_string(),
                mount_point: disk.mount_point().to_string_lossy().to_string(),
                total: disk.total_space(),
                available: disk.available_space(),
                file_system: disk.file_system().to_string_lossy().to_string(),
            })
            .collect::<Vec<_>>();

        let network = networks
            .iter()
            .map(|(name, data)| NetworkInfo {
                interface: name.clone(),
                received: data.received(),
                transmitted: data.transmitted(),
                packets_received: data.packets_received(),
                packets_transmitted: data.packets_transmitted(),
            })
            .collect::<Vec<_>>();

        let load = System::load_average();

        Ok(SystemInfoSnapshot {
            hostname: System::host_name().unwrap_or_else(|| "localhost".into()),
            os_name: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.to_string()),
            kernel_version: System::kernel_version().unwrap_or_else(|| "unknown".into()),
            architecture: std::env::consts::ARCH.to_string(),
            cpu,
            memory,
            disks,
            disk_io: read_local_disk_io(),
            network,
            uptime: System::uptime(),
            load_average: format!("{:.2}, {:.2}, {:.2}", load.one, load.five, load.fifteen),
        })
    }
}

fn read_local_disk_io() -> Vec<crate::types::DiskIoInfo> {
    #[cfg(target_os = "linux")]
    {
        return self::parse::parse_disk_io_info(
            &std::fs::read_to_string("/proc/diskstats").unwrap_or_default(),
        );
    }

    #[cfg(not(target_os = "linux"))]
    {
        Vec::new()
    }
}

#[cfg(test)]
mod tests {
    use super::parse::system::CpuTimes;
    use super::parse::CpuSnapshot;
    use super::*;

    #[tokio::test]
    async fn stop_system_info_monitoring_clears_cpu_snapshot() {
        let monitor = SystemMonitor::new();
        let (tx, _rx) = watch::channel(false);
        let session_id = "ssh-session";

        monitor
            .system_info_workers
            .insert(session_id.to_string(), tx);
        monitor.remote_cpu_snapshots.insert(
            session_id.to_string(),
            CpuSnapshot {
                total: CpuTimes { total: 10, idle: 2 },
                cores: Vec::new(),
            },
        );

        monitor
            .stop_system_info_monitoring(session_id)
            .await
            .expect("stop system info monitoring");

        assert!(!monitor.system_info_workers.contains_key(session_id));
        assert!(!monitor.remote_cpu_snapshots.contains_key(session_id));
    }

    #[tokio::test]
    async fn stop_session_monitoring_clears_all_worker_registries() {
        let monitor = SystemMonitor::new();
        let session_id = "ssh-session";

        let (process_tx, _process_rx) = watch::channel(false);
        let (system_tx, _system_rx) = watch::channel(false);

        monitor
            .process_workers
            .insert(session_id.to_string(), process_tx);
        monitor
            .system_info_workers
            .insert(session_id.to_string(), system_tx);
        monitor.remote_cpu_snapshots.insert(
            session_id.to_string(),
            CpuSnapshot {
                total: CpuTimes { total: 20, idle: 4 },
                cores: Vec::new(),
            },
        );

        monitor
            .stop_session_monitoring(session_id)
            .await
            .expect("stop session monitoring");

        assert!(!monitor.process_workers.contains_key(session_id));
        assert!(!monitor.system_info_workers.contains_key(session_id));
        assert!(!monitor.remote_cpu_snapshots.contains_key(session_id));
    }
}
