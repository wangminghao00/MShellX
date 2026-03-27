"use client";

import { useI18n } from "@hooks/app/use-i18n";
import { CodeBlock, PanelFrame, SubsectionTitle, formatJsonLogLines } from "./desktop-session-sidebar-primitives";
import type { DesktopRuntimeEffective } from "./desktop-session-sidebar-types";
import type { DesktopSessionSnapshot } from "@services/api/desktop-sessions";

type DesktopSessionVncDiagnosticsProps = {
  snapshot: DesktopSessionSnapshot | null;
  runtimeEffective?: DesktopRuntimeEffective | null;
};

export function DesktopSessionVncDiagnostics({
  snapshot,
  runtimeEffective = null,
}: DesktopSessionVncDiagnosticsProps) {
  const { t } = useI18n();

  return (
    <PanelFrame>
      <SubsectionTitle title={t("desktopSessionSidebar.vncDiagnostics")} />
      <div className="mt-3 space-y-3">
        <CodeBlock
          title={t("desktopSessionSidebar.canonicalParams")}
          lines={formatJsonLogLines(snapshot?.metadata.vncParams ?? null)}
        />
        <CodeBlock
          title={t("desktopSessionSidebar.resolvedLaunchParams")}
          lines={formatJsonLogLines(snapshot?.metadata.resolvedVncParams ?? null)}
        />
        <CodeBlock
          title={t("desktopSessionSidebar.runtimeEffective")}
          lines={formatJsonLogLines(runtimeEffective)}
        />
      </div>
    </PanelFrame>
  );
}
