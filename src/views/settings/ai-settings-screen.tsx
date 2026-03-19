import { AiSettingsPanel } from "@components/settings/ai-settings-panel";
import { SettingsShell } from "@components/settings/settings-shell";

export default function AiSettingsScreen() {
  return (
    <SettingsShell activeSection="ai">
      <AiSettingsPanel />
    </SettingsShell>
  );
}
