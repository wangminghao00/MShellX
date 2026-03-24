use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuInfo {
    pub usage: f32,
    pub cores: Vec<f32>,
    pub frequency: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryInfo {
    pub total: u64,
    pub used: u64,
    pub available: u64,
    pub swap_total: u64,
    pub swap_used: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskInfo {
    pub name: String,
    pub mount_point: String,
    pub total: u64,
    pub available: u64,
    pub file_system: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    pub command: String,
    pub cpu_usage: f32,
    pub memory: u64,
    pub status: String,
    pub ports: Vec<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessPreview {
    pub pid: u32,
    pub name: String,
    pub command: String,
    pub cpu_usage: f32,
    pub memory: u64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInfo {
    pub interface: String,
    pub received: u64,
    pub transmitted: u64,
    pub packets_received: u64,
    pub packets_transmitted: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskIoInfo {
    pub device: String,
    pub read_bytes: u64,
    pub write_bytes: u64,
    pub read_ios: u64,
    pub write_ios: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfoSnapshot {
    pub hostname: String,
    pub os_name: String,
    pub kernel_version: String,
    pub architecture: String,
    pub cpu: CpuInfo,
    pub memory: MemoryInfo,
    pub disks: Vec<DiskInfo>,
    pub disk_io: Vec<DiskIoInfo>,
    pub network: Vec<NetworkInfo>,
    pub uptime: u64,
    pub load_average: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskSummary {
    pub mount_point: String,
    pub total: u64,
    pub available: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAggregate {
    pub received: u64,
    pub transmitted: u64,
    pub packets_received: u64,
    pub packets_transmitted: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorSummarySnapshot {
    pub hostname: String,
    pub os_name: String,
    pub kernel_version: String,
    pub architecture: String,
    pub cpu: CpuInfo,
    pub memory: MemoryInfo,
    pub disks: Vec<DiskSummary>,
    pub network: NetworkAggregate,
    pub uptime: u64,
    pub load_average: String,
    pub top_processes: Vec<ProcessPreview>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessDetailStats {
    pub running: usize,
    pub sleeping: usize,
    pub zombie: usize,
    pub cpu_hot: usize,
    pub memory_heavy: usize,
    pub avg_cpu: f32,
    pub total_memory: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessDetailPage {
    pub page: u32,
    pub page_size: u32,
    pub total: usize,
    pub query: String,
    pub sort_key: String,
    pub sort_direction: String,
    pub status_filter: String,
    pub stats: ProcessDetailStats,
    pub rows: Vec<ProcessInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum MonitorMessage {
    SystemInfo { snapshot: SystemInfoSnapshot },
    ProcessList { processes: Vec<ProcessInfo> },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorPayload {
    pub session_id: String,
    pub data: MonitorMessage,
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        CpuInfo, MemoryInfo, MonitorMessage, MonitorPayload, ProcessDetailPage,
        ProcessDetailStats, ProcessInfo, SystemInfoSnapshot,
    };

    #[test]
    fn contract_monitor_payload_serializes_system_info_message() {
        let payload = MonitorPayload {
            session_id: "session-1".to_string(),
            data: MonitorMessage::SystemInfo {
                snapshot: SystemInfoSnapshot {
                    hostname: "demo-host".to_string(),
                    os_name: "Windows".to_string(),
                    kernel_version: "10.0".to_string(),
                    architecture: "x86_64".to_string(),
                    cpu: CpuInfo {
                        usage: 12.5,
                        cores: vec![10.0, 15.0],
                        frequency: 3200,
                    },
                    memory: MemoryInfo {
                        total: 16_000,
                        used: 8_000,
                        available: 8_000,
                        swap_total: 0,
                        swap_used: 0,
                    },
                    disks: vec![],
                    disk_io: vec![],
                    network: vec![],
                    uptime: 3600,
                    load_average: "0.10 0.20 0.30".to_string(),
                },
            },
        };

        let encoded = serde_json::to_value(payload).expect("monitor payload should encode");

        assert_eq!(encoded["sessionId"], json!("session-1"));
        assert_eq!(encoded["data"]["type"], json!("systemInfo"));
        assert_eq!(encoded["data"]["snapshot"]["hostname"], json!("demo-host"));
        assert_eq!(encoded["data"]["snapshot"]["cpu"]["cores"][1], json!(15.0));
    }

    #[test]
    fn contract_process_detail_page_serializes_stats_and_rows() {
        let page = ProcessDetailPage {
            page: 1,
            page_size: 20,
            total: 2,
            query: "ssh".to_string(),
            sort_key: "cpu".to_string(),
            sort_direction: "desc".to_string(),
            status_filter: "all".to_string(),
            stats: ProcessDetailStats {
                running: 1,
                sleeping: 1,
                zombie: 0,
                cpu_hot: 1,
                memory_heavy: 0,
                avg_cpu: 5.5,
                total_memory: 1024,
            },
            rows: vec![ProcessInfo {
                pid: 10,
                name: "ssh".to_string(),
                command: "ssh demo@host".to_string(),
                cpu_usage: 8.5,
                memory: 512,
                status: "running".to_string(),
                ports: vec![22],
            }],
        };

        let encoded = serde_json::to_value(page).expect("process detail page should encode");

        assert_eq!(encoded["page"], json!(1));
        assert_eq!(encoded["pageSize"], json!(20));
        assert_eq!(encoded["stats"]["running"], json!(1));
        assert_eq!(encoded["rows"][0]["name"], json!("ssh"));
        assert_eq!(encoded["rows"][0]["ports"][0], json!(22));
    }

    #[test]
    fn contract_monitor_message_process_list_deserializes_rows() {
        let raw = json!({
            "type": "processList",
            "processes": [
                {
                    "pid": 20,
                    "name": "node",
                    "command": "node server.js",
                    "cpuUsage": 3.2,
                    "memory": 2048,
                    "status": "sleeping",
                    "ports": [3000]
                }
            ]
        });

        let decoded: MonitorMessage =
            serde_json::from_value(raw).expect("process list should decode");

        match decoded {
            MonitorMessage::ProcessList { processes } => {
                assert_eq!(processes.len(), 1);
                assert_eq!(processes[0].pid, 20);
                assert_eq!(processes[0].ports, vec![3000]);
            }
            other => panic!("expected processList message, got {other:?}"),
        }
    }
}
