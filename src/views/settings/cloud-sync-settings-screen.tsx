import { CloudSyncSettingsPanel } from "@components/settings/cloud-sync-settings-panel";
import { SettingsShell } from "@components/settings/settings-shell";

export default function CloudSyncSettingsScreen() {
  return (
    <SettingsShell activeSection="cloud-sync">
      <CloudSyncSettingsPanel />
    </SettingsShell>
  );
}
