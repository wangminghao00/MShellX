import { AiSettingsPanel } from "@components/settings/ai-settings-panel";
import { SettingsSectionScreen } from "@views/settings/settings-section-screen";

export default function AiSettingsPage() {
  return (
    <SettingsSectionScreen section="ai">
      <AiSettingsPanel />
    </SettingsSectionScreen>
  );
}
