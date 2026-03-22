use crate::errors::Result;
use crate::services::ScriptService;
use crate::types::{ScriptRecordDto, UpdateScriptRequest};

#[derive(Debug, Clone)]
pub struct ScriptsApplicationService {
    inner: ScriptService,
}

impl ScriptsApplicationService {
    #[must_use]
    pub fn new(inner: ScriptService) -> Self {
        Self { inner }
    }

    pub fn list(&self) -> Result<Vec<ScriptRecordDto>> {
        self.inner.list()
    }

    pub fn create(&self, record: ScriptRecordDto) -> Result<ScriptRecordDto> {
        self.inner.create(record)
    }

    pub fn update(&self, id: &str, request: UpdateScriptRequest) -> Result<ScriptRecordDto> {
        self.inner.update(id, request)
    }

    pub fn delete(&self, id: &str) -> Result<()> {
        self.inner.delete(id)
    }

    pub fn replace_all(&self, records: Vec<ScriptRecordDto>) -> Result<Vec<ScriptRecordDto>> {
        self.inner.replace_all(records)
    }
}
