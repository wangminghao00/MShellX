use dashmap::DashMap;
use serde::Deserialize;

use crate::errors::{AppError, Result};
use crate::types::{CpuInfo, DiskInfo, DiskIoInfo, MemoryInfo, NetworkInfo, SystemInfoSnapshot};

#[derive(Debug, Clone, Copy)]
pub(crate) struct CpuTimes {
    pub(crate) total: u64,
    pub(crate) idle: u64,
}

#[derive(Debug, Clone)]
pub(crate) struct CpuSnapshot {
    pub(crate) total: CpuTimes,
    pub(crate) cores: Vec<CpuTimes>,
}

pub(crate) fn parse_remote_system_info(
    remote_cpu_snapshots: &DashMap<String, CpuSnapshot>,
    session_id: &str,
    raw: &str,
) -> Result<SystemInfoSnapshot> {
    let host_marker = "__MSHELLX_HOST__";
    let os_marker = "__MSHELLX_OS__";
    let kernel_marker = "__MSHELLX_KERNEL__";
    let arch_marker = "__MSHELLX_ARCH__";
    let cpu_marker = "__MSHELLX_CPU__";
    let mem_marker = "__MSHELLX_MEM__";
    let uptime_marker = "__MSHELLX_UPTIME__";
    let load_marker = "__MSHELLX_LOAD__";
    let freq_marker = "__MSHELLX_FREQ__";
    let disks_marker = "__MSHELLX_DISKS__";
    let net_marker = "__MSHELLX_NET__";
    let io_marker = "__MSHELLX_IO__";

    let (_, rest) = split_once(raw, host_marker)?;
    let (host_raw, rest) = split_once(rest, os_marker)?;
    let (os_raw, rest) = split_once(rest, kernel_marker)?;
    let (kernel_raw, rest) = split_once(rest, arch_marker)?;
    let (arch_raw, rest) = split_once(rest, cpu_marker)?;
    let (cpu_raw, rest) = split_once(rest, mem_marker)?;
    let (mem_raw, rest) = split_once(rest, uptime_marker)?;
    let (uptime_raw, rest) = split_once(rest, load_marker)?;
    let (load_raw, rest) = split_once(rest, freq_marker)?;
    let (freq_raw, rest) = split_once(rest, disks_marker)?;
    let (disks_raw, rest) = split_once(rest, net_marker)?;
    let (net_raw, io_raw) = split_once(rest, io_marker)?;

    let current_cpu = parse_cpu_snapshot(cpu_raw)?;
    let previous_cpu = remote_cpu_snapshots.insert(session_id.to_string(), current_cpu.clone());
    let cpu = build_cpu_info(
        previous_cpu.as_ref(),
        &current_cpu,
        parse_cpu_frequency(freq_raw),
    );

    let memory = parse_memory_info(mem_raw)?;
    let disks = parse_disk_info(disks_raw);
    let disk_io = parse_disk_io_info(io_raw);
    let network = parse_network_info(net_raw);
    let uptime = parse_uptime(uptime_raw);
    let load_average = parse_load_average(load_raw);

    Ok(SystemInfoSnapshot {
        hostname: host_raw
            .lines()
            .next()
            .unwrap_or("unknown")
            .trim()
            .to_string(),
        os_name: os_raw
            .lines()
            .next()
            .unwrap_or("unknown")
            .trim()
            .to_string(),
        kernel_version: kernel_raw
            .lines()
            .next()
            .unwrap_or("unknown")
            .trim()
            .to_string(),
        architecture: arch_raw
            .lines()
            .next()
            .unwrap_or("unknown")
            .trim()
            .to_string(),
        cpu,
        memory,
        disks,
        disk_io,
        network,
        uptime,
        load_average,
    })
}

pub(crate) fn parse_disk_io_info(raw: &str) -> Vec<DiskIoInfo> {
    let mut rows = raw
        .lines()
        .filter_map(|line| {
            let cols = line.split_whitespace().collect::<Vec<_>>();
            if cols.len() < 10 {
                return None;
            }
            let device = cols.get(2)?.to_string();
            if !include_disk_device(&device) {
                return None;
            }
            let read_ios = cols.get(3)?.parse::<u64>().ok()?;
            let read_sectors = cols.get(5)?.parse::<u64>().ok()?;
            let write_ios = cols.get(7)?.parse::<u64>().ok()?;
            let write_sectors = cols.get(9)?.parse::<u64>().ok()?;
            Some(DiskIoInfo {
                device,
                read_ios,
                write_ios,
                read_bytes: read_sectors.saturating_mul(512),
                write_bytes: write_sectors.saturating_mul(512),
            })
        })
        .collect::<Vec<_>>();

    rows.sort_by(|a, b| b.read_bytes.cmp(&a.read_bytes));
    rows
}

fn split_once<'a>(value: &'a str, marker: &str) -> Result<(&'a str, &'a str)> {
    value
        .split_once(marker)
        .map(|(left, right)| (left.trim(), right.trim()))
        .ok_or_else(|| AppError::Other(format!("Remote monitor payload missing marker: {marker}")))
}

fn parse_cpu_snapshot(raw: &str) -> Result<CpuSnapshot> {
    let mut lines = raw.lines().filter(|line| line.starts_with("cpu"));
    let total = lines
        .next()
        .ok_or_else(|| AppError::Other("Remote monitor payload missing cpu line".into()))
        .and_then(parse_cpu_times)?;
    let cores = lines
        .filter(|line| line.starts_with("cpu") && !line.starts_with("cpu "))
        .filter_map(|line| parse_cpu_times(line).ok())
        .collect();
    Ok(CpuSnapshot { total, cores })
}

fn parse_cpu_times(line: &str) -> Result<CpuTimes> {
    let values = line
        .split_whitespace()
        .skip(1)
        .filter_map(|part| part.parse::<u64>().ok())
        .collect::<Vec<_>>();
    if values.len() < 4 {
        return Err(AppError::Other(format!("Invalid cpu stat line: {line}")));
    }
    let idle = values.get(3).copied().unwrap_or(0) + values.get(4).copied().unwrap_or(0);
    let total = values.into_iter().sum();
    Ok(CpuTimes { total, idle })
}

fn build_cpu_info(
    previous: Option<&CpuSnapshot>,
    current: &CpuSnapshot,
    frequency: u64,
) -> CpuInfo {
    let usage = compute_cpu_usage(previous.map(|item| item.total), current.total);
    let cores = current
        .cores
        .iter()
        .enumerate()
        .map(|(index, core)| {
            compute_cpu_usage(
                previous.and_then(|item| item.cores.get(index).copied()),
                *core,
            )
        })
        .collect();

    CpuInfo {
        usage,
        cores,
        frequency,
    }
}

fn compute_cpu_usage(previous: Option<CpuTimes>, current: CpuTimes) -> f32 {
    let Some(previous) = previous else {
        return 0.0;
    };
    let total_delta = current.total.saturating_sub(previous.total);
    let idle_delta = current.idle.saturating_sub(previous.idle);
    if total_delta == 0 {
        return 0.0;
    }
    (((total_delta.saturating_sub(idle_delta)) as f64 / total_delta as f64) * 100.0) as f32
}

fn parse_cpu_frequency(raw: &str) -> u64 {
    raw.lines()
        .find_map(|line| line.split(':').nth(1))
        .and_then(|value| value.trim().parse::<f64>().ok())
        .map(|value| value.round() as u64)
        .unwrap_or(0)
}

fn parse_memory_info(raw: &str) -> Result<MemoryInfo> {
    let mut total = 0_u64;
    let mut available = 0_u64;
    let mut swap_total = 0_u64;
    let mut swap_free = 0_u64;

    for line in raw.lines() {
        let mut parts = line.split_whitespace();
        let Some(key) = parts.next() else {
            continue;
        };
        let value = parts
            .next()
            .and_then(|item| item.parse::<u64>().ok())
            .unwrap_or(0)
            * 1024;
        match key {
            "MemTotal:" => total = value,
            "MemAvailable:" => available = value,
            "SwapTotal:" => swap_total = value,
            "SwapFree:" => swap_free = value,
            _ => {}
        }
    }

    if total == 0 {
        return Err(AppError::Other(
            "Remote monitor payload missing MemTotal".into(),
        ));
    }

    let used = total.saturating_sub(available);
    let swap_used = swap_total.saturating_sub(swap_free);

    Ok(MemoryInfo {
        total,
        used,
        available,
        swap_total,
        swap_used,
    })
}

fn parse_uptime(raw: &str) -> u64 {
    raw.split_whitespace()
        .next()
        .and_then(|value| value.parse::<f64>().ok())
        .map(|value| value.floor() as u64)
        .unwrap_or(0)
}

fn parse_load_average(raw: &str) -> String {
    let values = raw.split_whitespace().take(3).collect::<Vec<_>>();
    if values.len() == 3 {
        format!("{}, {}, {}", values[0], values[1], values[2])
    } else {
        "0.00, 0.00, 0.00".to_string()
    }
}

fn parse_disk_info(raw: &str) -> Vec<DiskInfo> {
    raw.lines()
        .skip(1)
        .filter_map(|line| {
            let columns = line.split_whitespace().collect::<Vec<_>>();
            if columns.len() < 7 {
                return None;
            }
            let total = columns.get(2)?.parse::<u64>().ok()?.saturating_mul(1024);
            let available = columns.get(4)?.parse::<u64>().ok()?.saturating_mul(1024);
            Some(DiskInfo {
                name: columns.first()?.to_string(),
                file_system: columns.get(1)?.to_string(),
                total,
                available,
                mount_point: columns.last()?.to_string(),
            })
        })
        .collect()
}

fn parse_network_info(raw: &str) -> Vec<NetworkInfo> {
    raw.lines()
        .skip(2)
        .filter_map(|line| {
            let (name, values) = line.split_once(':')?;
            let stats = values.split_whitespace().collect::<Vec<_>>();
            if stats.len() < 10 {
                return None;
            }
            Some(NetworkInfo {
                interface: name.trim().to_string(),
                received: stats.first()?.parse::<u64>().ok()?,
                packets_received: stats.get(1)?.parse::<u64>().ok()?,
                transmitted: stats.get(8)?.parse::<u64>().ok()?,
                packets_transmitted: stats.get(9)?.parse::<u64>().ok()?,
            })
        })
        .collect()
}

fn include_disk_device(name: &str) -> bool {
    if name.starts_with("loop")
        || name.starts_with("ram")
        || name.starts_with("zram")
        || name.starts_with("fd")
    {
        return false;
    }
    let is_sd = name.starts_with("sd") && name.len() == 3;
    let is_vd = name.starts_with("vd") && name.len() == 3;
    let is_xvd = name.starts_with("xvd") && name.len() == 4;
    let is_nvme = name.starts_with("nvme") && !name.contains('p');
    let is_mmc = name.starts_with("mmcblk") && !name.contains('p');
    is_sd || is_vd || is_xvd || is_nvme || is_mmc
}

pub(crate) fn parse_remote_system_info_windows(raw: &str) -> Result<SystemInfoSnapshot> {
    let payload: WindowsSystemInfoPayload = serde_json::from_str(raw.trim()).map_err(|error| {
        AppError::Other(format!("Parse remote Windows system info failed: {error}"))
    })?;

    let memory_used = payload
        .memory
        .total
        .saturating_sub(payload.memory.available);

    Ok(SystemInfoSnapshot {
        hostname: payload.host,
        os_name: payload.os,
        kernel_version: payload.kernel,
        architecture: payload.arch,
        cpu: CpuInfo {
            usage: payload.cpu.usage,
            cores: payload.cpu.cores,
            frequency: payload.cpu.frequency,
        },
        memory: MemoryInfo {
            total: payload.memory.total,
            used: memory_used,
            available: payload.memory.available,
            swap_total: payload.memory.swap_total,
            swap_used: payload.memory.swap_used,
        },
        disks: payload
            .disks
            .into_iter()
            .map(|disk| DiskInfo {
                name: disk.name,
                mount_point: disk.mount_point,
                total: disk.total,
                available: disk.available,
                file_system: disk.file_system,
            })
            .collect(),
        disk_io: payload.disk_io,
        network: payload.network,
        uptime: payload.uptime,
        load_average: payload.load_average,
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowsSystemInfoPayload {
    host: String,
    os: String,
    kernel: String,
    arch: String,
    cpu: WindowsCpuInfo,
    memory: WindowsMemoryInfo,
    #[serde(default)]
    disks: Vec<WindowsDiskInfo>,
    #[serde(default)]
    disk_io: Vec<DiskIoInfo>,
    #[serde(default)]
    network: Vec<NetworkInfo>,
    uptime: u64,
    load_average: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowsCpuInfo {
    usage: f32,
    #[serde(default)]
    cores: Vec<f32>,
    #[serde(default)]
    frequency: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowsMemoryInfo {
    total: u64,
    available: u64,
    #[serde(default)]
    swap_total: u64,
    #[serde(default)]
    swap_used: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowsDiskInfo {
    name: String,
    mount_point: String,
    total: u64,
    available: u64,
    file_system: String,
}

#[cfg(test)]
mod tests {
    use super::parse_remote_system_info_windows;

    #[test]
    fn parses_windows_system_info_json() {
        let raw = r#"{"host":"WIN-01","os":"Windows 11 Pro","kernel":"10.0.22631","arch":"64-bit","cpu":{"usage":21.5,"cores":[20.0,23.0],"frequency":3200},"memory":{"total":16000,"available":6000,"swapTotal":0,"swapUsed":0},"disks":[{"name":"C:","mountPoint":"C:","total":100000,"available":45000,"fileSystem":"NTFS"}],"diskIo":[],"network":[],"uptime":3600,"loadAverage":"n/a"}"#;

        let snapshot = parse_remote_system_info_windows(raw).expect("windows system info");

        assert_eq!(snapshot.hostname, "WIN-01");
        assert_eq!(snapshot.os_name, "Windows 11 Pro");
        assert_eq!(snapshot.memory.used, 10000);
        assert_eq!(snapshot.disks.len(), 1);
    }
}
