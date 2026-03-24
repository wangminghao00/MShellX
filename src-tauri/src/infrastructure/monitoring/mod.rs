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

pub(super) const REMOTE_SYSTEM_INFO_COMMAND_UNIX: &str = r#"sh -lc 'echo "__MSHELLX_HOST__"; hostname 2>/dev/null || echo unknown; echo "__MSHELLX_OS__"; (grep PRETTY_NAME /etc/os-release 2>/dev/null | cut -d= -f2-) || uname -s; echo "__MSHELLX_KERNEL__"; uname -r 2>/dev/null || echo unknown; echo "__MSHELLX_ARCH__"; uname -m 2>/dev/null || echo unknown; echo "__MSHELLX_CPU__"; cat /proc/stat; echo "__MSHELLX_MEM__"; cat /proc/meminfo; echo "__MSHELLX_UPTIME__"; cat /proc/uptime; echo "__MSHELLX_LOAD__"; cat /proc/loadavg; echo "__MSHELLX_FREQ__"; grep -m1 "^cpu MHz" /proc/cpuinfo 2>/dev/null || true; echo "__MSHELLX_DISKS__"; df -kP -T 2>/dev/null; echo "__MSHELLX_NET__"; cat /proc/net/dev; echo "__MSHELLX_IO__"; cat /proc/diskstats'"#;
pub(super) const REMOTE_SYSTEM_INFO_COMMAND_WINDOWS: &str = r#"powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $os = Get-CimInstance Win32_OperatingSystem; $cpuUsage = 0; try { $cpuUsage = [math]::Round(([double]((Get-Counter '\Processor(_Total)\% Processor Time').CounterSamples | Select-Object -First 1 -ExpandProperty CookedValue)), 2) } catch {}; $cores = @(); try { $cores = @((Get-Counter '\Processor(*)\% Processor Time').CounterSamples | Where-Object { $_.InstanceName -match '^\d+$' } | Sort-Object { [int]$_.InstanceName } | ForEach-Object { [math]::Round(([double]$_.CookedValue), 2) }) } catch {}; $freq = 0; try { $freq = [uint64](Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty CurrentClockSpeed) } catch {}; $disks = @(); try { $disks = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { [pscustomobject]@{ name = ([string]$_.DeviceID); mountPoint = ([string]$_.DeviceID); total = [uint64]($_.Size); available = [uint64]($_.FreeSpace); fileSystem = ([string]$_.FileSystem) } }) } catch {}; $network = @(); try { $network = @(Get-NetAdapterStatistics | ForEach-Object { [pscustomobject]@{ interface = ([string]$_.Name); received = [uint64]($_.ReceivedBytes); transmitted = [uint64]($_.SentBytes); packetsReceived = [uint64]($_.ReceivedUnicastPackets); packetsTransmitted = [uint64]($_.SentUnicastPackets) } }) } catch {}; $payload = [pscustomobject]@{ host = ([string]$env:COMPUTERNAME); os = ([string]$os.Caption); kernel = ([string]$os.Version); arch = ([string]$os.OSArchitecture); cpu = [pscustomobject]@{ usage = $cpuUsage; cores = $cores; frequency = $freq }; memory = [pscustomobject]@{ total = ([uint64]$os.TotalVisibleMemorySize * 1024); available = ([uint64]$os.FreePhysicalMemory * 1024); swapTotal = 0; swapUsed = 0 }; disks = $disks; diskIo = @(); network = $network; uptime = [uint64]((New-TimeSpan -Start $os.LastBootUpTime -End (Get-Date)).TotalSeconds); loadAverage = 'n/a' }; $payload | ConvertTo-Json -Depth 6 -Compress""#;
pub(super) const REMOTE_PROCESS_LIST_COMMAND_UNIX: &str =
    "sh -lc 'ps -eo pid=,%cpu=,rss=,stat=,comm=,args= --sort=-%cpu'";
pub(super) const REMOTE_PROCESS_LIST_COMMAND_WINDOWS: &str = r#"powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $items = @(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.IDProcess -gt 0 -and $_.Name -ne '_Total' -and $_.Name -ne 'Idle' } | Sort-Object PercentProcessorTime -Descending | ForEach-Object { [pscustomobject]@{ pid = [uint32]$_.IDProcess; cpuUsage = [double]$_.PercentProcessorTime; memory = [uint64]$_.WorkingSetPrivate; status = 'running'; name = ([string]$_.Name); command = ([string]$_.Name); ports = @() } }); $items | ConvertTo-Json -Depth 4 -Compress""#;
pub(super) const REMOTE_PROCESS_PORT_COMMAND_UNIX: &str = "sh -lc 'ss -ltnp 2>/dev/null'";
pub(super) const REMOTE_PROCESS_PORT_COMMAND_WINDOWS: &str = r#"powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $items = @(); try { $items = @(Get-NetTCPConnection -State Listen | Group-Object -Property OwningProcess | ForEach-Object { [pscustomobject]@{ pid = [uint32]$_.Name; ports = @($_.Group | ForEach-Object { [uint16]$_.LocalPort } | Sort-Object -Unique) } }) } catch { $items = @() }; $items | ConvertTo-Json -Depth 4 -Compress""#;
pub(super) const REMOTE_KILL_PROCESS_COMMAND_WINDOWS_PREFIX: &str =
    "powershell -NoProfile -ExecutionPolicy Bypass -Command ";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum RemoteHostFlavor {
    UnixLike,
    Windows,
}

#[derive(Clone)]
pub struct SystemMonitor {
    system: Arc<Mutex<System>>,
    disks: Arc<Mutex<Disks>>,
    networks: Arc<Mutex<Networks>>,
    process_workers: Arc<DashMap<String, watch::Sender<bool>>>,
    system_info_workers: Arc<DashMap<String, watch::Sender<bool>>>,
    remote_cpu_snapshots: Arc<DashMap<String, CpuSnapshot>>,
    remote_host_flavors: Arc<DashMap<String, RemoteHostFlavor>>,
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
            remote_host_flavors: Arc::new(DashMap::new()),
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
