"use client";

import { Wrench } from "lucide-react";
import { cn } from "@utils/cn";
import { useI18n } from "@hooks/app/use-i18n";
import { DesktopSessionOverviewPanels } from "./desktop-session-overview-panels";
import { DesktopSessionTrustPanel } from "./desktop-session-trust-panel";
import { DesktopSessionVncDiagnostics } from "./desktop-session-vnc-diagnostics";
import { SidebarSection } from "./desktop-session-sidebar-primitives";
import type { DesktopSessionSidebarProps } from "./desktop-session-sidebar-types";

export type {
  DesktopRuntimeEffective,
  SessionChatMessage,
  SessionSharedFile,
  ViewerStats,
} from "./desktop-session-sidebar-types";

export function DesktopSessionSidebar({
  variant = "stacked",
  className,
  showTrustTools = false,
  trustActionRequired = null,
  trustedFingerprints = [],
  customCaCertificates = [],
  trustBusy = false,
  onTrustFingerprint,
  onImportCustomCa,
  onRevokeFingerprint,
  onRevokeCustomCa,
  runtimeEffective = null,
  snapshot,
  ...rest
}: DesktopSessionSidebarProps) {
  const { t } = useI18n();
  const singleCard = variant === "singleCard";
  const hasVncDiagnostics = Boolean(
    snapshot?.metadata.vncParams || snapshot?.metadata.resolvedVncParams,
  );
  const advancedVisible = showTrustTools || hasVncDiagnostics;

  return (
    <div
      className={cn(
        singleCard
          ? "flex h-full min-h-0 flex-col overflow-hidden rounded-[30px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,var(--theme-bg-secondary)_22%)] shadow-[0_20px_50px_color-mix(in_srgb,black_18%,transparent)] backdrop-blur-md"
          : "flex min-h-0 flex-col gap-4 overflow-auto",
        className,
      )}
    >
      <div className={cn(singleCard ? "min-h-0 flex-1 overflow-auto px-5 py-5" : "")}>
        <DesktopSessionOverviewPanels
          snapshot={snapshot}
          runtimeEffective={runtimeEffective}
          singleCard={singleCard}
          {...rest}
        />

        {advancedVisible ? (
          <SidebarSection
            title={t("desktopSessionSidebar.advanced")}
            icon={Wrench}
            singleCard={singleCard}
          >
            {showTrustTools ? (
              <DesktopSessionTrustPanel
                snapshot={snapshot}
                trustActionRequired={trustActionRequired}
                trustedFingerprints={trustedFingerprints}
                customCaCertificates={customCaCertificates}
                trustBusy={trustBusy}
                onTrustFingerprint={onTrustFingerprint}
                onImportCustomCa={onImportCustomCa}
                onRevokeFingerprint={onRevokeFingerprint}
                onRevokeCustomCa={onRevokeCustomCa}
              />
            ) : null}

            {hasVncDiagnostics ? (
              <DesktopSessionVncDiagnostics
                snapshot={snapshot}
                runtimeEffective={runtimeEffective}
              />
            ) : null}
          </SidebarSection>
        ) : null}
      </div>
    </div>
  );
}
