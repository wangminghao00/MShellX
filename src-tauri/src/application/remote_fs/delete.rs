use std::sync::Arc;

use crate::core::runtime_session::RemoteFileSystemPort;
use crate::errors::Result;

pub(super) async fn delete_remote_entry_tree(
    remote_fs: Arc<dyn RemoteFileSystemPort>,
    remote_path: &str,
    is_dir: bool,
) -> Result<()> {
    if !is_dir {
        return remote_fs.delete(remote_path, false).await;
    }

    // Delete directories in post-order so non-empty folders are removed safely.
    let mut stack = vec![(remote_path.to_string(), false)];
    while let Some((current_path, children_loaded)) = stack.pop() {
        if children_loaded {
            remote_fs.delete(&current_path, true).await?;
            continue;
        }

        stack.push((current_path.clone(), true));
        let children = remote_fs.list_dir(&current_path).await?;
        for child in children.into_iter().rev() {
            if child.is_dir {
                stack.push((child.path, false));
            } else {
                remote_fs.delete(&child.path, false).await?;
            }
        }
    }

    Ok(())
}
