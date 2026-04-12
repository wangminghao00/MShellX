import { SystemSettingsPanel } from "@components/settings/system-settings-panel";
import { SettingsSectionScreen } from "@views/settings/settings-section-screen";

export default function SystemSettingsPage() {
  return (
    <SettingsSectionScreen section="system">
      <SystemSettingsPanel />
    </SettingsSectionScreen>
  );
}
