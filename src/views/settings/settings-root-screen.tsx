"use client";

import { SettingsShell, type SettingsSection } from "@components/settings/settings-shell";
import { SystemSettingsPanel } from "@components/settings/system-settings-panel";
import { ThemeSettingsPanel } from "@components/settings/theme-settings-panel";
import { MonitorSettingsPanel } from "@components/settings/monitor-settings-panel";
import { AiSettingsPanel } from "@components/settings/ai-settings-panel";
import { TerminalSettingsPanel } from "@components/settings/terminal-settings-panel";
import { HelpSettingsPanel } from "@components/settings/help-settings-panel";
import { CloudSyncSettingsPanel } from "@components/settings/cloud-sync-settings-panel";
import { UpdateSettingsPanel } from "@components/settings/update-settings-panel";

type SettingsRootScreenProps = {
  pathname: string;
  active?: boolean;
  preloaded?: boolean;
};

function resolveSettingsSection(pathname: string): SettingsSection {
  if (pathname.startsWith("/settings/theme")) return "theme";
  if (pathname.startsWith("/settings/monitor")) return "monitor";
  if (pathname.startsWith("/settings/ai")) return "ai";
  if (pathname.startsWith("/settings/terminal")) return "terminal";
  if (pathname.startsWith("/settings/help")) return "help";
  if (pathname.startsWith("/settings/cloud-sync")) return "cloud-sync";
  if (pathname.startsWith("/settings/updates")) return "updates";
  return "system";
}

export default function SettingsRootScreen({
  pathname,
}: SettingsRootScreenProps) {
  const activeSection = resolveSettingsSection(pathname);

  const sectionContent = (() => {
    switch (activeSection) {
      case "theme":
        return <ThemeSettingsPanel />;
      case "monitor":
        return <MonitorSettingsPanel />;
      case "ai":
        return <AiSettingsPanel />;
      case "terminal":
        return <TerminalSettingsPanel />;
      case "help":
        return <HelpSettingsPanel />;
      case "cloud-sync":
        return <CloudSyncSettingsPanel />;
      case "updates":
        return <UpdateSettingsPanel />;
      case "system":
      default:
        return <SystemSettingsPanel />;
    }
  })();

  return (
    <SettingsShell activeSection={activeSection}>
      <div className="h-full min-h-0">{sectionContent}</div>
    </SettingsShell>
  );
}
