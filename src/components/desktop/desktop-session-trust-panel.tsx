"use client";

import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { useI18n } from "@hooks/app/use-i18n";
import type {
  DesktopRecoveryAction,
  DesktopSessionSnapshot,
  VncCustomCaCertificate,
  VncTrustedFingerprint,
} from "@services/api/desktop-sessions";
import { PanelFrame, SubsectionTitle } from "./desktop-session-sidebar-primitives";

type DesktopSessionTrustPanelProps = {
  snapshot: DesktopSessionSnapshot | null;
  trustActionRequired?: DesktopRecoveryAction | null;
  trustedFingerprints?: VncTrustedFingerprint[];
  customCaCertificates?: VncCustomCaCertificate[];
  trustBusy?: boolean;
  onTrustFingerprint?: () => void;
  onImportCustomCa?: (files: FileList | null) => void;
  onRevokeFingerprint?: (fingerprintSha256: string) => void;
  onRevokeCustomCa?: (fingerprintSha256: string) => void;
};

export function DesktopSessionTrustPanel({
  snapshot,
  trustActionRequired = null,
  trustedFingerprints = [],
  customCaCertificates = [],
  trustBusy = false,
  onTrustFingerprint,
  onImportCustomCa,
  onRevokeFingerprint,
  onRevokeCustomCa,
}: DesktopSessionTrustPanelProps) {
  const { t } = useI18n();

  return (
    <PanelFrame>
      <SubsectionTitle title={t("desktopSessionSidebar.trustRecovery")} />
      <div className="mt-3 space-y-3">
        {snapshot?.metadata.security?.peerCertificateFingerprintSha256 ? (
          <div className="rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_76%,transparent)] px-3 py-2 text-sm text-[color:var(--theme-text-primary)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
              {t("desktopSessionSidebar.certificateFingerprint")}
            </div>
            <div className="mt-2 break-all font-mono text-[12px]">
              {snapshot.metadata.security.peerCertificateFingerprintSha256}
            </div>
          </div>
        ) : null}

        {snapshot?.lastFailureKind === "trust" ? (
          <div className="rounded-2xl border border-[color:color-mix(in_srgb,var(--theme-warning)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_10%,transparent)] px-3 py-2 text-xs leading-5 text-[color:var(--theme-text-primary)]">
            {trustActionRequired === "importCustomCa"
              ? t("desktopSessionSidebar.trustRecoveryCaHint")
              : t("desktopSessionSidebar.trustRecoveryFingerprintHint")}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={trustActionRequired === "approveFingerprint" ? "secondary" : "outline"}
            className="rounded-2xl"
            disabled={trustBusy || !snapshot?.metadata.security?.peerCertificateFingerprintSha256}
            onClick={onTrustFingerprint}
          >
            {t("desktopSessionSidebar.approveFingerprint")}
          </Button>
        </div>

        <Input
          type="file"
          accept=".crt,.cer,.pem"
          disabled={trustBusy}
          onChange={(event) => {
            onImportCustomCa?.(event.target.files);
            event.currentTarget.value = "";
          }}
        />

        <div className="space-y-2">
          <SubsectionTitle title={t("desktopSessionSidebar.approvedFingerprints")} />
          <div className="space-y-2">
            {trustedFingerprints.length === 0 ? (
              <div className="text-xs text-[color:var(--theme-text-secondary)]">
                {t("desktopSessionSidebar.approvedFingerprintsEmpty")}
              </div>
            ) : (
              trustedFingerprints.map((record) => (
                <div
                  key={`${record.host}-${record.port}-${record.fingerprintSha256}`}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_76%,transparent)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm text-[color:var(--theme-text-primary)]">
                      {record.host}:{record.port}
                    </div>
                    <div className="break-all text-[11px] text-[color:var(--theme-text-secondary)]">
                      {record.fingerprintSha256}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="rounded-full"
                    disabled={trustBusy}
                    onClick={() => onRevokeFingerprint?.(record.fingerprintSha256)}
                  >
                    {t("desktopSessionSidebar.revoke")}
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-2">
          <SubsectionTitle title={t("desktopSessionSidebar.importedCustomCas")} />
          <div className="space-y-2">
            {customCaCertificates.length === 0 ? (
              <div className="text-xs text-[color:var(--theme-text-secondary)]">
                {t("desktopSessionSidebar.importedCustomCasEmpty")}
              </div>
            ) : (
              customCaCertificates.map((record) => (
                <div
                  key={record.fingerprintSha256}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_76%,transparent)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm text-[color:var(--theme-text-primary)]">
                      {record.displayName}
                    </div>
                    <div className="break-all text-[11px] text-[color:var(--theme-text-secondary)]">
                      {record.fingerprintSha256}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="rounded-full"
                    disabled={trustBusy}
                    onClick={() => onRevokeCustomCa?.(record.fingerprintSha256)}
                  >
                    {t("desktopSessionSidebar.revoke")}
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </PanelFrame>
  );
}
