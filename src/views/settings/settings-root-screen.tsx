"use client";

import { SettingsShell, type SettingsSection } from "@components/settings/settings-shell";
import { SystemSettingsPanel } from "@components/settings/system-settings-panel";
import { ThemeSettingsPanel } from "@components/settings/theme-settings-panel";
import { AiSettingsPanel } from "@components/settings/ai-settings-panel";
import { TerminalSettingsPanel } from "@components/settings/terminal-settings-panel";

type SettingsRootScreenProps = {
  pathname: string;
  active?: boolean;
  preloaded?: boolean;
};

function resolveSettingsSection(pathname: string): SettingsSection {
  if (pathname.startsWith("/settings/theme")) return "theme";
  if (pathname.startsWith("/settings/monitor")) return "system";
  if (pathname.startsWith("/settings/ai")) return "ai";
  if (pathname.startsWith("/settings/terminal")) return "terminal";
  if (pathname.startsWith("/settings/help")) return "system";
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
      case "ai":
        return <AiSettingsPanel />;
      case "terminal":
        return <TerminalSettingsPanel />;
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
