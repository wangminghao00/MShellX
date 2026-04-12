use serde::{Deserialize, Serialize};

use super::{ConnectionConfigDraftDto, ConnectionNodeDto, ConnectionProfileDto};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateFolderRequest {
    pub parent_id: Option<String>,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateFolderRequest {
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateConfigRequest {
    pub parent_id: Option<String>,
    #[serde(flatten)]
    pub draft: ConnectionConfigDraftDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateConfigRequest {
    #[serde(flatten)]
    pub draft: ConnectionConfigDraftDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportConnectionsRequest {
    pub version: i32,
    #[serde(default)]
    pub exported_at: Option<i64>,
    pub nodes: Vec<ConnectionNodeDto>,
    #[serde(default)]
    pub profiles: Vec<ConnectionProfileDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSecretPayloadDto {
    pub password: Option<String>,
    pub private_key: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub proxy_password: Option<String>,
    pub relay_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProfileRequest {
    pub parent_id: Option<String>,
    pub profile: ConnectionProfileDto,
    pub secret_payload: Option<ProfileSecretPayloadDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProfileRequest {
    pub profile: ConnectionProfileDto,
    pub secret_payload: Option<ProfileSecretPayloadDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionExportPayloadDto {
    pub version: i32,
    pub exported_at: i64,
    pub nodes: Vec<ConnectionNodeDto>,
    pub profiles: Vec<ConnectionProfileDto>,
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{ConnectionExportPayloadDto, ImportConnectionsRequest};
    use crate::types::{ConnectionFolderNodeDto, ConnectionNodeDto, ConnectionNodeKind};

    fn sample_folder_node() -> ConnectionNodeDto {
        ConnectionNodeDto::Folder(ConnectionFolderNodeDto {
            id: "folder-1".to_string(),
            kind: ConnectionNodeKind::Folder,
            parent_id: None,
            name: "Servers".to_string(),
            created_at: 10,
            updated_at: 20,
        })
    }

    #[test]
    fn contract_connection_export_payload_serializes_stably() {
        let payload = ConnectionExportPayloadDto {
            version: 3,
            exported_at: 123,
            nodes: vec![sample_folder_node()],
            profiles: vec![],
        };

        let encoded =
            serde_json::to_value(payload).expect("connection export payload should encode");

        assert_eq!(encoded["version"], json!(3));
        assert_eq!(encoded["exportedAt"], json!(123));
        assert_eq!(encoded["nodes"][0]["kind"], json!("folder"));
        assert_eq!(encoded["nodes"][0]["name"], json!("Servers"));
        assert_eq!(encoded["profiles"], json!([]));
    }

    #[test]
    fn contract_import_connections_request_deserializes_nodes_array() {
        let raw = json!({
            "version": 3,
            "exportedAt": 99,
            "nodes": [
                {
                    "id": "folder-2",
                    "kind": "folder",
                    "parentId": null,
                    "name": "Imported",
                    "createdAt": 1,
                    "updatedAt": 2
                }
            ],
            "profiles": []
        });

        let decoded: ImportConnectionsRequest =
            serde_json::from_value(raw).expect("import request should decode");

        assert_eq!(decoded.version, 3);
        assert_eq!(decoded.exported_at, Some(99));
        assert_eq!(decoded.nodes.len(), 1);
        assert_eq!(decoded.profiles.len(), 0);
        match &decoded.nodes[0] {
            ConnectionNodeDto::Folder(node) => {
                assert_eq!(node.id, "folder-2");
                assert_eq!(node.name, "Imported");
            }
            other => panic!("expected folder node, got {other:?}"),
        }
    }
}
