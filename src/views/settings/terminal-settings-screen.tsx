import { SettingsShell } from "@components/settings/settings-shell";
import { TerminalSettingsPanel } from "@components/settings/terminal-settings-panel";

export default function TerminalSettingsScreen() {
  return (
    <SettingsShell activeSection="terminal">
      <TerminalSettingsPanel />
    </SettingsShell>
  );
}
