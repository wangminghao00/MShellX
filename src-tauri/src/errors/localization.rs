use crate::api::response::{ApiErrorCode, ApiLocale};

pub(super) fn localize(locale: ApiLocale, zh_cn: &str, zh_tw: &str, en_us: &str) -> String {
    match locale {
        ApiLocale::ZhCn => zh_cn.to_string(),
        ApiLocale::ZhTw => zh_tw.to_string(),
        ApiLocale::EnUs => en_us.to_string(),
    }
}

pub(super) fn classify_other_code(message: &str) -> ApiErrorCode {
    let lower = message.to_ascii_lowercase();
    if lower.contains("unsupported daemon command") {
        ApiErrorCode::UnsupportedCommand
    } else if lower.contains("vnc") || lower.contains("vencrypt") || lower.contains("tight") {
        ApiErrorCode::VncFailure
    } else if lower.contains("rdp") {
        ApiErrorCode::RdpFailure
    } else if lower.contains("mosh") {
        ApiErrorCode::MoshFailure
    } else if lower.contains("rlogin") {
        ApiErrorCode::RloginFailure
    } else if lower.contains("telnet") {
        ApiErrorCode::TelnetFailure
    } else if lower.contains("serial") {
        ApiErrorCode::SerialFailure
    } else if lower.contains("sftp") || lower.contains("remote_fs") || lower.contains("remote fs") {
        ApiErrorCode::RemoteFsFailure
    } else if lower.contains("transfer") {
        ApiErrorCode::TransferFailure
    } else if lower.contains("scheduler") || lower.contains("cron") || lower.contains("task") {
        ApiErrorCode::SchedulerFailure
    } else if lower.contains("monitor") || lower.contains("process") {
        ApiErrorCode::MonitoringFailure
    } else if lower.contains("websocket") || lower.contains("realtime") {
        ApiErrorCode::RealtimeFailure
    } else if lower.contains("trust")
        || lower.contains("certificate")
        || lower.contains("fingerprint")
    {
        ApiErrorCode::TrustFailure
    } else if lower.contains("auth") {
        ApiErrorCode::AuthenticationFailure
    } else if lower.contains("proxy") || lower.contains("http") || lower.contains("rpc") {
        ApiErrorCode::RpcTransportFailure
    } else if lower.contains("connection") {
        ApiErrorCode::ConnectionOperationFailed
    } else {
        ApiErrorCode::InternalFailure
    }
}

pub(super) fn localize_other(locale: ApiLocale, code: ApiErrorCode) -> String {
    match code {
        ApiErrorCode::UnsupportedCommand => localize(
            locale,
            "涓嶆敮鎸佺殑鍛戒护",
            "涓嶆敮鎻寸殑鍛戒护",
            "Unsupported command",
        ),
        ApiErrorCode::VncFailure => localize(
            locale,
            "VNC 浼氳瘽鎿嶄綔澶辫触",
            "VNC 鏈冭┍鎿嶄綔澶辨晽",
            "VNC operation failed",
        ),
        ApiErrorCode::RdpFailure => localize(
            locale,
            "RDP 浼氳瘽鎿嶄綔澶辫触",
            "RDP 鏈冭┍鎿嶄綔澶辨晽",
            "RDP operation failed",
        ),
        ApiErrorCode::MoshFailure => localize(
            locale,
            "MOSH 鎿嶄綔澶辫触",
            "MOSH 鎿嶄綔澶辨晽",
            "MOSH operation failed",
        ),
        ApiErrorCode::RloginFailure => localize(
            locale,
            "Rlogin 鎿嶄綔澶辫触",
            "Rlogin 鎿嶄綔澶辨晽",
            "Rlogin operation failed",
        ),
        ApiErrorCode::TelnetFailure => localize(
            locale,
            "Telnet 鎿嶄綔澶辫触",
            "Telnet 鎿嶄綔澶辨晽",
            "Telnet operation failed",
        ),
        ApiErrorCode::SerialFailure => localize(
            locale,
            "涓插彛浼氳瘽鎿嶄綔澶辫触",
            "搴忓垪鍩犳渻瑭辨搷浣滃け鏁?",
            "Serial session operation failed",
        ),
        ApiErrorCode::RemoteFsFailure => localize(
            locale,
            "杩滅▼鏂囦欢鎿嶄綔澶辫触",
            "閬犵妾旀鎿嶄綔澶辨晽",
            "Remote file operation failed",
        ),
        ApiErrorCode::TransferFailure => localize(
            locale,
            "鏂囦欢浼犺緭澶辫触",
            "妾旀鍌宠几澶辨晽",
            "File transfer failed",
        ),
        ApiErrorCode::SchedulerFailure => localize(
            locale,
            "浠诲姟璋冨害澶辫触",
            "浠诲嫏鎺掔▼澶辨晽",
            "Scheduler operation failed",
        ),
        ApiErrorCode::MonitoringFailure => localize(
            locale,
            "鐩戞帶鎿嶄綔澶辫触",
            "鐩ｆ帶鎿嶄綔澶辨晽",
            "Monitoring operation failed",
        ),
        ApiErrorCode::RealtimeFailure => localize(
            locale,
            "瀹炴椂閫氶亾鎿嶄綔澶辫触",
            "鍗虫檪閫氶亾鎿嶄綔澶辨晽",
            "Realtime channel failed",
        ),
        ApiErrorCode::TrustFailure => localize(
            locale,
            "瀹夊叏淇′换鏍￠獙澶辫触",
            "瀹夊叏淇′换椹楄瓑澶辨晽",
            "Security trust validation failed",
        ),
        ApiErrorCode::RpcTransportFailure => localize(
            locale,
            "鏈湴鏈嶅姟閫氫俊澶辫触",
            "鏈湴鏈嶅嫏閫氳▕澶辨晽",
            "Local service transport failed",
        ),
        ApiErrorCode::ConnectionOperationFailed => localize(
            locale,
            "杩炴帴绠＄悊鎿嶄綔澶辫触",
            "閫ｇ窔绠＄悊鎿嶄綔澶辨晽",
            "Connection operation failed",
        ),
        ApiErrorCode::AuthenticationFailure => localize(
            locale,
            "璁よ瘉澶辫触",
            "椹楄瓑澶辨晽",
            "Authentication failed",
        ),
        _ => localize(locale, "鍐呴儴閿欒", "鍏抽儴閷", "Internal error"),
    }
}
