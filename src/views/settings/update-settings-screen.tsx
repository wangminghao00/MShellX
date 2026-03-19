import { SettingsShell } from "@components/settings/settings-shell";
import { UpdateSettingsPanel } from "@components/settings/update-settings-panel";

export default function UpdateSettingsScreen() {
  return (
    <SettingsShell activeSection="updates">
      <UpdateSettingsPanel />
    </SettingsShell>
  );
}
