use super::{RuntimeDesktopPreferences, RuntimeSessionsApplicationService};
use crate::errors::Result;
use crate::types::ConnectionProtocol;

impl RuntimeSessionsApplicationService {
    pub(super) async fn apply_desktop_preferences(
        &self,
        protocol: ConnectionProtocol,
        session_id: &str,
        preferences: Option<&RuntimeDesktopPreferences>,
    ) -> Result<()> {
        let Some(preferences) = preferences else {
            return Ok(());
        };

        if let Some(profile) = preferences.profile {
            match protocol {
                ConnectionProtocol::Rdp => {
                    self.rdp.set_profile(session_id, profile).await?;
                }
                ConnectionProtocol::Vnc => {
                    self.vnc.set_profile(session_id, profile).await?;
                }
                _ => {}
            }
        }

        if let Some(target_fps) = preferences.target_fps {
            let app_handle = self.realtime.app_handle()?;
            match protocol {
                ConnectionProtocol::Rdp => {
                    self.rdp
                        .set_target_fps(&app_handle, session_id, target_fps)
                        .await?;
                }
                ConnectionProtocol::Vnc => {
                    self.vnc
                        .set_target_fps(&app_handle, session_id, target_fps)
                        .await?;
                }
                _ => {}
            }
        }

        Ok(())
    }
}
