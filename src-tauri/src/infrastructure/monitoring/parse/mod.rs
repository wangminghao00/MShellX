mod process;
pub(super) mod system;

pub(super) use self::process::{
    parse_remote_process_list, parse_remote_process_list_windows, parse_remote_process_ports,
    parse_remote_process_ports_windows,
};
pub(super) use self::system::{
    parse_remote_system_info, parse_remote_system_info_windows, CpuSnapshot,
};
