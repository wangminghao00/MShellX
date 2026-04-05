use serde_json::json;

use crate::ai::models::{AgentStepDto, AgentStepStatus, ChatRequest, ChatTaskHint};
use crate::ai::repo::{knowledge_repo, provider_repo};
use crate::errors::Result;
use crate::utils::{generate_id, unix_timestamp_ms};

#[derive(Debug, Clone)]
pub struct OrchestrationPlan {
    pub analyze_step: AgentStepDto,
    pub context_step: Option<AgentStepDto>,
    pub rag_step: Option<AgentStepDto>,
    pub execute_step: AgentStepDto,
    pub response_step: AgentStepDto,
}

impl OrchestrationPlan {
    pub fn build(req: &ChatRequest) -> Result<Self> {
        let mut step_order = 1_i64;
        let analyze_step = build_step(
            req,
            &mut step_order,
            "analyze",
            "分析需求与执行约束",
            json!({
                "phase": "analyze",
                "message": req.message,
                "taskHint": task_hint_label(req.task_hint),
            }),
        );
        let context_step = has_page_context(req).then(|| {
            build_step(
                req,
                &mut step_order,
                "context",
                "整理当前页面与会话上下文",
                json!({
                    "phase": "context",
                    "pagePath": req.page_context.page_path,
                    "pageTitle": req.page_context.page_title,
                    "hasSummary": !req.page_context.summary.trim().is_empty(),
                    "hasSelectedEntity": req.page_context.selected_entity != serde_json::Value::Null,
                    "hasData": req.page_context.data != serde_json::Value::Null,
                }),
            )
        });
        let rag_step = rag_enabled().map(|enabled| {
            enabled.then(|| {
                build_step(
                    req,
                    &mut step_order,
                    "rag",
                    "检索知识库中的相关线索",
                    json!({
                        "phase": "rag",
                        "topK": 6,
                    }),
                )
            })
        })?;
        let execute_step = build_step(
            req,
            &mut step_order,
            "execute",
            &primary_objective_title(&req.message, req.task_hint),
            json!({
                "phase": "execute",
                "message": req.message,
            }),
        );
        let response_step = build_step(
            req,
            &mut step_order,
            "respond",
            "整理结果并流式输出答复",
            json!({
                "phase": "respond",
            }),
        );

        Ok(Self {
            analyze_step,
            context_step,
            rag_step,
            execute_step,
            response_step,
        })
    }

    pub fn steps(&self) -> Vec<AgentStepDto> {
        let mut steps = vec![self.analyze_step.clone()];
        if let Some(step) = &self.context_step {
            steps.push(step.clone());
        }
        if let Some(step) = &self.rag_step {
            steps.push(step.clone());
        }
        steps.push(self.execute_step.clone());
        steps.push(self.response_step.clone());
        steps
    }

    pub fn titles(&self) -> Vec<String> {
        self.steps()
            .into_iter()
            .map(|step| step.title)
            .collect::<Vec<_>>()
    }

    pub fn settle_open_steps(
        &mut self,
        status: AgentStepStatus,
        detail: &str,
    ) -> Vec<AgentStepDto> {
        let mut updates = Vec::new();
        for step in [
            Some(&mut self.analyze_step),
            self.context_step.as_mut(),
            self.rag_step.as_mut(),
            Some(&mut self.execute_step),
            Some(&mut self.response_step),
        ]
        .into_iter()
        .flatten()
        {
            if matches!(
                step.status,
                AgentStepStatus::Succeeded | AgentStepStatus::Failed | AgentStepStatus::Canceled
            ) {
                continue;
            }
            updates.push(update_step(step, status, detail, None));
        }
        updates
    }
}

pub fn update_step(
    step: &mut AgentStepDto,
    status: AgentStepStatus,
    detail: impl Into<String>,
    output: Option<serde_json::Value>,
) -> AgentStepDto {
    let now = unix_timestamp_ms() as i64;
    if matches!(status, AgentStepStatus::Running) {
        step.started_at = now;
    }
    step.status = status;
    step.detail = detail.into();
    step.updated_at = now;
    if let Some(output) = output {
        step.output = output;
    }
    step.finished_at = if matches!(
        status,
        AgentStepStatus::Succeeded | AgentStepStatus::Failed | AgentStepStatus::Canceled
    ) {
        Some(now)
    } else {
        None
    };
    step.clone()
}

fn build_step(
    req: &ChatRequest,
    step_order: &mut i64,
    phase: &str,
    title: &str,
    input: serde_json::Value,
) -> AgentStepDto {
    let now = unix_timestamp_ms() as i64;
    let step = AgentStepDto {
        id: generate_id(),
        run_id: req.run_id.clone(),
        step_order: *step_order,
        step_type: "plan".to_string(),
        title: title.to_string(),
        status: AgentStepStatus::Pending,
        detail: String::new(),
        input,
        output: json!({}),
        started_at: now,
        updated_at: now,
        finished_at: None,
    };
    *step_order += 1;
    let _ = phase;
    step
}

fn rag_enabled() -> Result<bool> {
    let has_sources = knowledge_repo::list_sources()?
        .into_iter()
        .any(|source| source.enabled);
    if !has_sources {
        return Ok(false);
    }
    Ok(provider_repo::enabled_vector_store_profile()?.is_some())
}

fn has_page_context(req: &ChatRequest) -> bool {
    !req.page_context.page_title.trim().is_empty()
        || !req.page_context.page_path.trim().is_empty()
        || !req.page_context.summary.trim().is_empty()
        || req
            .page_context
            .active_session_id
            .as_deref()
            .is_some_and(|value| !value.trim().is_empty())
        || req.page_context.selected_entity != serde_json::Value::Null
        || req.page_context.data != serde_json::Value::Null
        || req
            .thread_id
            .as_deref()
            .is_some_and(|value| !value.trim().is_empty())
}

fn primary_objective_title(message: &str, task_hint: ChatTaskHint) -> String {
    let normalized = normalize_message(message);
    if normalized.is_empty() {
        return default_objective(task_hint).to_string();
    }

    let lower = normalized.to_ascii_lowercase();
    if lower.contains("codex")
        && contains_any(
            &normalized,
            &["排查", "定位", "调试", "debug", "troubleshoot"],
        )
    {
        return "排查 Codex 全链路问题".to_string();
    }
    if contains_any(&normalized, &["编排", "orchestrate", "workflow", "plan"]) {
        return "自动编排执行任务".to_string();
    }
    if contains_any(&normalized, &["重构", "refactor"])
        && contains_any(&normalized, &["清理", "clean", "废弃", "legacy"])
    {
        return "重构相关实现并清理废弃代码".to_string();
    }
    if contains_any(
        &normalized,
        &["排查", "定位", "调试", "debug", "troubleshoot"],
    ) {
        return "排查并定位当前问题".to_string();
    }
    if contains_any(&normalized, &["修复", "解决", "fix", "resolve"]) {
        return "修复问题并验证结果".to_string();
    }
    if contains_any(&normalized, &["重构", "refactor"]) {
        return "重构相关实现".to_string();
    }
    if contains_any(&normalized, &["优化", "optimiz", "improve"]) {
        return "优化当前方案".to_string();
    }
    if contains_any(
        &normalized,
        &[
            "实现",
            "支持",
            "新增",
            "补充",
            "完善",
            "implement",
            "support",
            "add",
            "enhance",
        ],
    ) {
        return "实现所需能力".to_string();
    }
    if contains_any(
        &normalized,
        &["总结", "分析", "解释", "compare", "review", "summarize"],
    ) {
        return "分析并输出结论".to_string();
    }

    trim_title(&normalized).unwrap_or_else(|| default_objective(task_hint).to_string())
}

fn normalize_message(message: &str) -> String {
    message
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim()
        .to_string()
}

fn contains_any(haystack: &str, needles: &[&str]) -> bool {
    let lower = haystack.to_ascii_lowercase();
    needles
        .iter()
        .any(|needle| haystack.contains(needle) || lower.contains(&needle.to_ascii_lowercase()))
}

fn trim_title(value: &str) -> Option<String> {
    let trimmed = value
        .trim_matches(|char: char| {
            matches!(
                char,
                '，' | ',' | '。' | '.' | ';' | '；' | ':' | '：' | '!' | '！' | '?' | '？'
            )
        })
        .trim();
    if trimmed.is_empty() {
        return None;
    }
    let mut chars = trimmed.chars();
    let shortened = chars.by_ref().take(24).collect::<String>();
    Some(if chars.next().is_some() {
        format!("{shortened}...")
    } else {
        shortened
    })
}

fn default_objective(task_hint: ChatTaskHint) -> &'static str {
    match task_hint {
        ChatTaskHint::Code => "执行代码相关任务",
        ChatTaskHint::General => "完成当前请求",
    }
}

fn task_hint_label(value: ChatTaskHint) -> &'static str {
    match value {
        ChatTaskHint::Code => "code",
        ChatTaskHint::General => "general",
    }
}

#[cfg(test)]
mod tests {
    use super::primary_objective_title;
    use crate::ai::models::ChatTaskHint;

    #[test]
    fn detects_codex_debug_objective() {
        assert_eq!(
            primary_objective_title("排查一下 codex 全链路无反应", ChatTaskHint::Code),
            "排查 Codex 全链路问题"
        );
    }

    #[test]
    fn detects_orchestration_objective() {
        assert_eq!(
            primary_objective_title("还需要支持根据需求自动编排任务", ChatTaskHint::General),
            "自动编排执行任务"
        );
    }

    #[test]
    fn falls_back_for_generic_code_request() {
        assert_eq!(
            primary_objective_title("  ", ChatTaskHint::Code),
            "执行代码相关任务"
        );
    }
}
