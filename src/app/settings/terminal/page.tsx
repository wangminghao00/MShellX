import { TerminalSettingsPanel } from "@components/settings/terminal-settings-panel";
import { SettingsSectionScreen } from "@views/settings/settings-section-screen";

export default function TerminalPage() {
  return (
    <SettingsSectionScreen section="terminal">
      <TerminalSettingsPanel />
    </SettingsSectionScreen>
  );
}
