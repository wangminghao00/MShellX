import { SettingsShell } from "@components/settings/settings-shell";
import { SystemSettingsPanel } from "@components/settings/system-settings-panel";

export default function SystemSettingsScreen() {
  return (
    <SettingsShell activeSection="system">
      <SystemSettingsPanel />
    </SettingsShell>
  );
}
