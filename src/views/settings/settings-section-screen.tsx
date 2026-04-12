import type { ReactNode } from "react";
import {
  SettingsShell,
  type SettingsSection,
} from "@components/settings/settings-shell";

type SettingsSectionScreenProps = {
  section: SettingsSection;
  children: ReactNode;
};

export function SettingsSectionScreen({
  section,
  children,
}: SettingsSectionScreenProps) {
  return (
    <SettingsShell activeSection={section}>
      <div className="h-full min-h-0">{children}</div>
    </SettingsShell>
  );
}
