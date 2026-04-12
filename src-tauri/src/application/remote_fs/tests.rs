use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use tokio::time::{sleep, Duration};

use super::delete::delete_remote_entry_tree;
use super::path::sanitize_download_target_path;
use super::RemoteFileSystemApplicationService;
use crate::api::response::{ApiErrorCode, ApiLocale};
use crate::core::runtime_session::{
    RemoteFileSystemPort, RuntimeSessionCapability, RuntimeSessionControlPort,
    RuntimeSessionDescriptor, RuntimeSessionRegistration, RuntimeSessionRegistry,
    RuntimeSessionType,
};
use crate::errors::{AppError, Result};
use crate::protocols::shared::sftp::{SftpFileInfo, SftpTextFile};

#[derive(Clone)]
struct MockRemoteFs {
    tree: Arc<HashMap<String, Vec<SftpFileInfo>>>,
    deleted: Arc<Mutex<Vec<(String, bool)>>>,
}

impl MockRemoteFs {
    fn new(tree: HashMap<String, Vec<SftpFileInfo>>) -> Self {
        Self {
            tree: Arc::new(tree),
            deleted: Arc::new(Mutex::new(Vec::new())),
        }
    }
}

#[async_trait]
impl RemoteFileSystemPort for MockRemoteFs {
    async fn list_dir(&self, path: &str) -> Result<Vec<SftpFileInfo>> {
        self.tree
            .get(path)
            .cloned()
            .ok_or_else(|| AppError::Other(format!("Missing mock directory: {path}")))
    }

    async fn stat(&self, path: &str) -> Result<SftpFileInfo> {
        Err(AppError::Other(format!("Unexpected stat call for {path}")))
    }

    async fn create_dir(&self, path: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected create_dir call for {path}"
        )))
    }

    async fn create_file(&self, path: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected create_file call for {path}"
        )))
    }

    async fn delete(&self, path: &str, is_dir: bool) -> Result<()> {
        self.deleted
            .lock()
            .expect("mock delete log should lock")
            .push((path.to_string(), is_dir));
        Ok(())
    }

    async fn rename(&self, old_path: &str, new_path: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected rename call for {old_path} -> {new_path}"
        )))
    }

    async fn read_file(&self, path: &str) -> Result<SftpTextFile> {
        Err(AppError::Other(format!(
            "Unexpected read_file call for {path}"
        )))
    }

    async fn write_file(&self, path: &str, content: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected write_file call for {path} ({content})"
        )))
    }

    async fn upload(
        &self,
        local_path: &str,
        remote_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected upload call for {local_path} -> {remote_path} ({task_id:?})"
        )))
    }

    async fn download(
        &self,
        remote_path: &str,
        local_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected download call for {remote_path} -> {local_path} ({task_id:?})"
        )))
    }

    fn clear_finished_transfers(&self) -> Result<usize> {
        Ok(0)
    }
}

#[derive(Clone, Default)]
struct RecordingRemoteFs {
    created_files: Arc<Mutex<Vec<String>>>,
    read_files: Arc<HashMap<String, SftpTextFile>>,
    written_files: Arc<Mutex<Vec<(String, String)>>>,
}

#[async_trait]
impl RemoteFileSystemPort for RecordingRemoteFs {
    async fn list_dir(&self, path: &str) -> Result<Vec<SftpFileInfo>> {
        Err(AppError::Other(format!(
            "Unexpected list_dir call for {path}"
        )))
    }

    async fn stat(&self, path: &str) -> Result<SftpFileInfo> {
        Err(AppError::Other(format!("Unexpected stat call for {path}")))
    }

    async fn create_dir(&self, path: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected create_dir call for {path}"
        )))
    }

    async fn create_file(&self, path: &str) -> Result<()> {
        self.created_files
            .lock()
            .expect("create file log should lock")
            .push(path.to_string());
        Ok(())
    }

    async fn delete(&self, path: &str, is_dir: bool) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected delete call for {path} ({is_dir})"
        )))
    }

    async fn rename(&self, old_path: &str, new_path: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected rename call for {old_path} -> {new_path}"
        )))
    }

    async fn read_file(&self, path: &str) -> Result<SftpTextFile> {
        self.read_files
            .get(path)
            .cloned()
            .ok_or_else(|| AppError::Other(format!("Missing mock file content: {path}")))
    }

    async fn write_file(&self, path: &str, content: &str) -> Result<()> {
        self.written_files
            .lock()
            .expect("write file log should lock")
            .push((path.to_string(), content.to_string()));
        Ok(())
    }

    async fn upload(
        &self,
        local_path: &str,
        remote_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected upload call for {local_path} -> {remote_path} ({task_id:?})"
        )))
    }

    async fn download(
        &self,
        remote_path: &str,
        local_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected download call for {remote_path} -> {local_path} ({task_id:?})"
        )))
    }

    fn clear_finished_transfers(&self) -> Result<usize> {
        Ok(0)
    }
}

#[derive(Clone)]
struct ConcurrentTransferRemoteFs {
    tree: Arc<HashMap<String, Vec<SftpFileInfo>>>,
    uploads: Arc<Mutex<Vec<(String, String)>>>,
    downloads: Arc<Mutex<Vec<(String, String)>>>,
    active_uploads: Arc<AtomicUsize>,
    active_downloads: Arc<AtomicUsize>,
    max_uploads: Arc<AtomicUsize>,
    max_downloads: Arc<AtomicUsize>,
}

impl ConcurrentTransferRemoteFs {
    fn new(tree: HashMap<String, Vec<SftpFileInfo>>) -> Self {
        Self {
            tree: Arc::new(tree),
            uploads: Arc::new(Mutex::new(Vec::new())),
            downloads: Arc::new(Mutex::new(Vec::new())),
            active_uploads: Arc::new(AtomicUsize::new(0)),
            active_downloads: Arc::new(AtomicUsize::new(0)),
            max_uploads: Arc::new(AtomicUsize::new(0)),
            max_downloads: Arc::new(AtomicUsize::new(0)),
        }
    }
}

fn update_max(target: &AtomicUsize, candidate: usize) {
    let mut current = target.load(Ordering::SeqCst);
    while candidate > current {
        match target.compare_exchange(current, candidate, Ordering::SeqCst, Ordering::SeqCst) {
            Ok(_) => return,
            Err(next) => current = next,
        }
    }
}

#[async_trait]
impl RemoteFileSystemPort for ConcurrentTransferRemoteFs {
    async fn list_dir(&self, path: &str) -> Result<Vec<SftpFileInfo>> {
        self.tree
            .get(path)
            .cloned()
            .ok_or_else(|| AppError::Other(format!("Missing mock directory: {path}")))
    }

    async fn stat(&self, path: &str) -> Result<SftpFileInfo> {
        if let Some((_, children)) = self
            .tree
            .iter()
            .find(|(_, children)| children.iter().any(|child| child.path == path))
        {
            if let Some(child) = children.iter().find(|child| child.path == path) {
                return Ok(child.clone());
            }
        }

        self.tree
            .get(path)
            .map(|_| mock_dir(path))
            .ok_or_else(|| AppError::Other(format!("Missing stat entry: {path}")))
    }

    async fn create_dir(&self, _path: &str) -> Result<()> {
        Ok(())
    }

    async fn create_file(&self, path: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected create_file call for {path}"
        )))
    }

    async fn delete(&self, path: &str, is_dir: bool) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected delete call for {path} ({is_dir})"
        )))
    }

    async fn rename(&self, old_path: &str, new_path: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected rename call for {old_path} -> {new_path}"
        )))
    }

    async fn read_file(&self, path: &str) -> Result<SftpTextFile> {
        Err(AppError::Other(format!(
            "Unexpected read_file call for {path}"
        )))
    }

    async fn write_file(&self, path: &str, content: &str) -> Result<()> {
        Err(AppError::Other(format!(
            "Unexpected write_file call for {path} ({content})"
        )))
    }

    async fn upload(
        &self,
        local_path: &str,
        remote_path: &str,
        _task_id: Option<&str>,
    ) -> Result<()> {
        let active = self.active_uploads.fetch_add(1, Ordering::SeqCst) + 1;
        update_max(&self.max_uploads, active);
        sleep(Duration::from_millis(40)).await;
        self.uploads
            .lock()
            .expect("upload log should lock")
            .push((local_path.to_string(), remote_path.to_string()));
        self.active_uploads.fetch_sub(1, Ordering::SeqCst);
        Ok(())
    }

    async fn download(
        &self,
        remote_path: &str,
        local_path: &str,
        _task_id: Option<&str>,
    ) -> Result<()> {
        let active = self.active_downloads.fetch_add(1, Ordering::SeqCst) + 1;
        update_max(&self.max_downloads, active);
        sleep(Duration::from_millis(40)).await;
        self.downloads
            .lock()
            .expect("download log should lock")
            .push((remote_path.to_string(), local_path.to_string()));
        self.active_downloads.fetch_sub(1, Ordering::SeqCst);
        Ok(())
    }

    fn clear_finished_transfers(&self) -> Result<usize> {
        Ok(0)
    }
}

#[derive(Clone, Default)]
struct NoopControlPort;

#[async_trait]
impl RuntimeSessionControlPort for NoopControlPort {
    async fn close(&self) -> Result<()> {
        Ok(())
    }

    async fn reconnect(&self) -> Result<()> {
        Ok(())
    }
}

fn build_service(remote_fs: Arc<dyn RemoteFileSystemPort>) -> RemoteFileSystemApplicationService {
    let registry = RuntimeSessionRegistry::new();
    registry
        .register(RuntimeSessionRegistration {
            descriptor: RuntimeSessionDescriptor {
                session_id: "session-1".to_string(),
                session_type: RuntimeSessionType::Ssh,
                capabilities: vec![RuntimeSessionCapability::RemoteFs],
                connection_id: None,
                host: Some("127.0.0.1".to_string()),
                port: Some(22),
                display_name: "mock".to_string(),
            },
            control: Arc::new(NoopControlPort),
            terminal: None,
            remote_exec: None,
            remote_fs: Some(remote_fs),
            port_forward: None,
        })
        .expect("runtime session should register");
    RemoteFileSystemApplicationService::new(registry)
}

fn mock_file(path: &str) -> SftpFileInfo {
    SftpFileInfo {
        name: path.rsplit('/').next().unwrap_or(path).to_string(),
        path: path.to_string(),
        size: 1,
        is_dir: false,
        permissions: 0,
        modified: 0,
        uid: None,
        gid: None,
    }
}

fn mock_dir(path: &str) -> SftpFileInfo {
    SftpFileInfo {
        name: path.rsplit('/').next().unwrap_or(path).to_string(),
        path: path.to_string(),
        size: 0,
        is_dir: true,
        permissions: 0,
        modified: 0,
        uid: None,
        gid: None,
    }
}

#[tokio::test]
async fn delete_nested_remote_directory_recursively() {
    let mock = MockRemoteFs::new(HashMap::from([
        (
            "/var".to_string(),
            vec![mock_dir("/var/log"), mock_file("/var/readme.txt")],
        ),
        (
            "/var/log".to_string(),
            vec![mock_file("/var/log/app.log"), mock_dir("/var/log/archive")],
        ),
        (
            "/var/log/archive".to_string(),
            vec![mock_file("/var/log/archive/old.log")],
        ),
    ]));
    let deleted = mock.deleted.clone();
    let remote_fs: Arc<dyn RemoteFileSystemPort> = Arc::new(mock);

    delete_remote_entry_tree(remote_fs, "/var", true)
        .await
        .expect("recursive delete should succeed");

    assert_eq!(
        deleted.lock().expect("mock delete log should lock").clone(),
        vec![
            ("/var/readme.txt".to_string(), false),
            ("/var/log/app.log".to_string(), false),
            ("/var/log/archive/old.log".to_string(), false),
            ("/var/log/archive".to_string(), true),
            ("/var/log".to_string(), true),
            ("/var".to_string(), true),
        ]
    );
}

#[tokio::test]
async fn file_api_methods_delegate_to_remote_fs_port() {
    let mock = RecordingRemoteFs {
        read_files: Arc::new(HashMap::from([(
            "/tmp/demo.txt".to_string(),
            SftpTextFile {
                content: "demo".to_string(),
                size: 4,
            },
        )])),
        ..RecordingRemoteFs::default()
    };
    let created = mock.created_files.clone();
    let written = mock.written_files.clone();
    let service = build_service(Arc::new(mock));

    service
        .create_file("session-1", "/tmp/demo.txt")
        .await
        .expect("create file should delegate");
    let payload = service
        .read_file("session-1", "/tmp/demo.txt")
        .await
        .expect("read file should delegate");
    service
        .write_file("session-1", "/tmp/demo.txt", "updated")
        .await
        .expect("write file should delegate");

    assert_eq!(
        created.lock().expect("create log should lock").clone(),
        vec!["/tmp/demo.txt".to_string()]
    );
    assert_eq!(payload.content, "demo");
    assert_eq!(payload.size, 4);
    assert_eq!(
        written.lock().expect("write log should lock").clone(),
        vec![("/tmp/demo.txt".to_string(), "updated".to_string())]
    );
}

#[tokio::test]
async fn single_download_rejects_relative_local_path() {
    let service = build_service(Arc::new(RecordingRemoteFs::default()));

    let error = service
        .download("session-1", "/tmp/demo.txt", "downloads/demo.txt", None)
        .await
        .expect_err("relative local download path should be rejected");

    assert_eq!(error.code(), ApiErrorCode::InvalidArgument);
    assert_eq!(
        error.localized_message(ApiLocale::EnUs),
        "Parameter `local_path` must be an absolute path"
    );
}

#[tokio::test]
async fn batch_download_rejects_relative_target_directory() {
    let service = build_service(Arc::new(RecordingRemoteFs::default()));

    let error = service
        .download_entries(
            "session-1",
            &["/tmp/demo.txt".to_string()],
            "downloads",
            Some("batch"),
        )
        .await
        .expect_err("relative batch download directory should be rejected");

    assert_eq!(error.code(), ApiErrorCode::InvalidArgument);
    assert_eq!(
        error.localized_message(ApiLocale::EnUs),
        "Parameter `local_target_dir` must be an absolute path"
    );
}

#[test]
fn download_leaf_name_is_sanitized_for_host_filesystem() {
    let local_path =
        sanitize_download_target_path(Path::new(r"C:\Users\Administrator\Downloads\report?.log"));
    assert_eq!(
        local_path,
        Path::new(r"C:\Users\Administrator\Downloads\report_.log")
    );
}

#[cfg(target_os = "windows")]
#[test]
fn windows_reserved_device_name_is_sanitized() {
    let local_path =
        sanitize_download_target_path(Path::new(r"C:\Users\Administrator\Downloads\CON.txt"));
    assert_eq!(
        local_path,
        Path::new(r"C:\Users\Administrator\Downloads\CON_.txt")
    );
}

#[tokio::test]
async fn download_entries_dispatches_multiple_downloads_concurrently() {
    let mock = ConcurrentTransferRemoteFs::new(HashMap::from([(
        "/data".to_string(),
        vec![mock_file("/data/a.log"), mock_file("/data/b.log")],
    )]));
    let downloads = mock.downloads.clone();
    let max_downloads = mock.max_downloads.clone();
    let service = build_service(Arc::new(mock));

    let temp_dir = std::env::temp_dir().join(format!(
        "mshellx-download-test-{}",
        crate::utils::generate_id()
    ));
    std::fs::create_dir_all(&temp_dir).expect("temp download root should exist");
    service
        .download_entries(
            "session-1",
            &["/data/a.log".to_string(), "/data/b.log".to_string()],
            temp_dir.to_string_lossy().as_ref(),
            Some("batch"),
        )
        .await
        .expect("batch download should succeed");

    assert_eq!(downloads.lock().expect("download log should lock").len(), 2);
    assert!(
        max_downloads.load(Ordering::SeqCst) >= 2,
        "expected concurrent downloads, observed max concurrency {}",
        max_downloads.load(Ordering::SeqCst)
    );
}

#[tokio::test]
async fn upload_entries_dispatches_multiple_uploads_concurrently() {
    let mock = ConcurrentTransferRemoteFs::new(HashMap::from([(
        "/uploads".to_string(),
        vec![mock_dir("/uploads/folder"), mock_file("/uploads/root.txt")],
    )]));
    let uploads = mock.uploads.clone();
    let max_uploads = mock.max_uploads.clone();
    let service = build_service(Arc::new(mock));

    let root_dir = std::env::temp_dir().join(format!(
        "mshellx-upload-test-{}",
        crate::utils::generate_id()
    ));
    std::fs::create_dir_all(&root_dir).expect("temp upload root should exist");
    let folder = root_dir.join("folder");
    std::fs::create_dir_all(&folder).expect("temp upload folder should exist");
    std::fs::write(root_dir.join("root.txt"), b"root").expect("write root upload file");
    std::fs::write(folder.join("nested.txt"), b"nested").expect("write nested upload file");

    service
        .upload_entries(
            "session-1",
            &[
                root_dir.join("root.txt").to_string_lossy().to_string(),
                folder.to_string_lossy().to_string(),
            ],
            "/uploads",
        )
        .await
        .expect("batch upload should succeed");

    assert_eq!(uploads.lock().expect("upload log should lock").len(), 2);
    assert!(
        max_uploads.load(Ordering::SeqCst) >= 2,
        "expected concurrent uploads, observed max concurrency {}",
        max_uploads.load(Ordering::SeqCst)
    );
}
