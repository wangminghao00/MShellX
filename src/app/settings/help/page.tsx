import { HelpSettingsPanel } from "@components/settings/help-settings-panel";
import { SettingsSectionScreen } from "@views/settings/settings-section-screen";

export default function HelpSettingsPage() {
  return (
    <SettingsSectionScreen section="help">
      <HelpSettingsPanel />
    </SettingsSectionScreen>
  );
}
