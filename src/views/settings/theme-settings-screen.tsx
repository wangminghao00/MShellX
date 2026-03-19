import { SettingsShell } from "@components/settings/settings-shell";
import { ThemeSettingsPanel } from "@components/settings/theme-settings-panel";

export default function ThemeSettingsScreen() {
  return (
    <SettingsShell activeSection="theme">
      <ThemeSettingsPanel />
    </SettingsShell>
  );
}
