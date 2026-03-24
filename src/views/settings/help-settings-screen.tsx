import { HelpSettingsPanel } from "@components/settings/help-settings-panel";
import { SettingsShell } from "@components/settings/settings-shell";

export default function HelpSettingsScreen() {
  return (
    <SettingsShell activeSection="help">
      <HelpSettingsPanel />
    </SettingsShell>
  );
}
