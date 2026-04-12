use std::sync::OnceLock;

static PROCESS_LOGGER: OnceLock<()> = OnceLock::new();

pub fn init_process_logger(process_name: &str) {
    let process_name = process_name.to_string();
    let _ = PROCESS_LOGGER.get_or_init(|| {
        let logger_name = process_name.clone();
        let dispatch = tauri_plugin_log::fern::Dispatch::new()
            .level(log::LevelFilter::Warn)
            .level_for("mshellx::ai", log::LevelFilter::Info)
            .level_for("mshellx_lib::ai", log::LevelFilter::Info)
            .format(move |out, message, record| {
                out.finish(format_args!(
                    "[{}][{}][{}] {}",
                    logger_name,
                    record.level(),
                    record.target(),
                    message
                ))
            })
            .chain(std::io::stdout());

        if let Err(error) = dispatch.apply() {
            eprintln!(
                "[{}][WARN][logging] initialize process logger failed: {}",
                process_name, error
            );
        }
    });
}
