import { MonitorSettingsPanel } from "@components/settings/monitor-settings-panel";
import { SettingsShell } from "@components/settings/settings-shell";

export default function MonitorSettingsScreen() {
  return (
    <SettingsShell activeSection="monitor">
      <MonitorSettingsPanel />
    </SettingsShell>
  );
}
