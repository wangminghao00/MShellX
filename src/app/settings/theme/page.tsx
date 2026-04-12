import { ThemeSettingsPanel } from "@components/settings/theme-settings-panel";
import { SettingsSectionScreen } from "@views/settings/settings-section-screen";

export default function ThemePage() {
  return (
    <SettingsSectionScreen section="theme">
      <ThemeSettingsPanel />
    </SettingsSectionScreen>
  );
}
