use crate::types::{ProcessDetailPage, ProcessDetailStats, ProcessInfo};

use super::service_protocol::ProcessDetailSubscription;

pub(super) fn build_slot_key(window_id: &str, slot_id: &str) -> String {
    format!("{window_id}:{slot_id}")
}

pub(super) fn window_id_from_slot_key(slot_key: &str) -> &str {
    slot_key
        .rsplit_once(':')
        .map(|(window_id, _)| window_id)
        .unwrap_or(slot_key)
}

pub(super) fn count_terminal_history_lines(data: &str) -> usize {
    data.as_bytes()
        .iter()
        .filter(|byte| **byte == b'\n')
        .count()
}

pub(super) fn build_process_detail_page(
    processes: &[ProcessInfo],
    subscription: &ProcessDetailSubscription,
) -> ProcessDetailPage {
    let normalized_query = subscription.query.trim().to_lowercase();
    let mut filtered = processes
        .iter()
        .filter(|process| match subscription.status_filter.as_str() {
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
                || process
                    .ports
                    .iter()
                    .any(|port| port.to_string().contains(&normalized_query))
        })
        .cloned()
        .collect::<Vec<_>>();

    sort_processes(
        &mut filtered,
        &subscription.sort_key,
        &subscription.sort_direction,
    );

    let stats = build_process_detail_stats(&filtered);
    let total = filtered.len();
    let page_size = subscription.page_size.max(1) as usize;
    let total_pages = total.max(1).div_ceil(page_size);
    let page = subscription.page.max(1) as usize;
    let clamped_page = page.min(total_pages.max(1));
    let start = (clamped_page - 1) * page_size;
    let end = (start + page_size).min(total);
    let rows = if start >= total {
        Vec::new()
    } else {
        filtered[start..end].to_vec()
    };

    ProcessDetailPage {
        page: clamped_page as u32,
        page_size: subscription.page_size.max(1),
        total,
        query: subscription.query.clone(),
        sort_key: subscription.sort_key.clone(),
        sort_direction: subscription.sort_direction.clone(),
        status_filter: subscription.status_filter.clone(),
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
    let cpu_hot = processes
        .iter()
        .filter(|process| process.cpu_usage > 10.0)
        .count();
    let memory_heavy = processes
        .iter()
        .filter(|process| process.memory > 256 * 1024 * 1024)
        .count();
    let total_memory = processes.iter().map(|process| process.memory).sum::<u64>();
    let avg_cpu = if total == 0 {
        0.0
    } else {
        processes
            .iter()
            .map(|process| process.cpu_usage)
            .sum::<f32>()
            / total as f32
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
