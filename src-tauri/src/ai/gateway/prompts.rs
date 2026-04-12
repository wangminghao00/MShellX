use super::*;

impl AiGateway {
    pub(super) fn build_prompt(
        &self,
        _req: &ChatRequest,
        _rag_context: Option<&str>,
        _plan_titles: &[String],
    ) -> String {
        String::new()
    }

    pub(super) fn build_codex_prompt(
        &self,
        _req: &ChatRequest,
        _rag_context: Option<&str>,
        _plan_titles: &[String],
    ) -> String {
        String::new()
    }
}
