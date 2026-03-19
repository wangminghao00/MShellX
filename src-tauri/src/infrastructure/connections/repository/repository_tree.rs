use std::collections::HashMap;

use crate::types::{ConnectionNodeDto, ConnectionNodeKind, WorkspaceConnectionTreeNode};

pub(super) fn build_workspace_tree(
    nodes: Vec<ConnectionNodeDto>,
) -> Vec<WorkspaceConnectionTreeNode> {
    let items = nodes
        .into_iter()
        .map(|node| match node {
            ConnectionNodeDto::Folder(folder) => (
                folder.id.clone(),
                folder.parent_id.clone(),
                WorkspaceConnectionTreeNode {
                    id: folder.id,
                    name: folder.name,
                    kind: ConnectionNodeKind::Folder,
                    protocol: None,
                    host: None,
                    port: None,
                    username: None,
                    children: Vec::new(),
                },
            ),
            ConnectionNodeDto::Config(config) => (
                config.id.clone(),
                config.parent_id.clone(),
                WorkspaceConnectionTreeNode {
                    id: config.id,
                    name: config.name,
                    kind: ConnectionNodeKind::Config,
                    protocol: Some(config.protocol),
                    host: Some(config.host),
                    port: Some(config.port),
                    username: Some(config.username),
                    children: Vec::new(),
                },
            ),
        })
        .collect::<Vec<_>>();

    let by_id = items
        .iter()
        .map(|(id, _, node)| (id.clone(), node.clone()))
        .collect::<HashMap<_, _>>();
    let mut children_map = HashMap::<String, Vec<String>>::new();
    let mut roots = Vec::<String>::new();

    for (id, parent_id, _) in &items {
        if let Some(parent_id) = parent_id {
            children_map
                .entry(parent_id.clone())
                .or_default()
                .push(id.clone());
        } else {
            roots.push(id.clone());
        }
    }

    roots
        .into_iter()
        .map(|id| assemble_node(&id, &by_id, &children_map))
        .collect()
}

fn assemble_node(
    id: &str,
    nodes: &HashMap<String, WorkspaceConnectionTreeNode>,
    children_map: &HashMap<String, Vec<String>>,
) -> WorkspaceConnectionTreeNode {
    let mut node = nodes.get(id).cloned().expect("workspace tree node exists");
    node.children = children_map
        .get(id)
        .into_iter()
        .flatten()
        .map(|child_id| assemble_node(child_id, nodes, children_map))
        .collect();
    node
}
