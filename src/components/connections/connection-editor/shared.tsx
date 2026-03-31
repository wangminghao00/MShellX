import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { cn } from "@utils/cn";
import type { ConnectionConfigDraft } from "@models/connections/connection-types";
import type { ConnectionProfile } from "@models/connections/connection-profile";

export type SectionId =
  | "ssh"
  | "sshGeneral"
  | "sshAuth"
  | "sshNetwork"
  | "mosh"
  | "telnet"
  | "rlogin"
  | "serial"
  | "terminal"
  | "proxy"
  | "rdp"
  | "vnc"
  | "vncGeneral"
  | "vncSecurity"
  | "vncViewer"
  | "vncPerformance";

export type DraftSetter = Dispatch<SetStateAction<ConnectionConfigDraft>>;

export const connectionEditorTypography = {
  dialogTitle: "text-[15px] font-semibold leading-6",
  sectionTitle: "text-sm font-semibold leading-6",
  body: "text-sm leading-6",
  label:
    "text-[12px] font-semibold leading-5 tracking-[0.01em] text-[color:var(--theme-form-label)]",
  hint: "text-[13px] leading-5 text-[color:var(--theme-form-helper)]",
  nav: "text-sm leading-5",
};

export const connectionEditorUi = {
  card: "app-interactive-surface rounded-[20px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_62%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-4 shadow-[0_5px_12px_color-mix(in_srgb,var(--theme-shadow-color)_5%,transparent)] backdrop-blur-[6px] sm:p-5",
  cardTitle:
    "flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]",
  fieldGrid: "grid gap-4 md:grid-cols-2",
  denseFieldGrid: "grid gap-3 sm:grid-cols-2",
  input:
    "h-9 border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] text-[var(--theme-text-primary)] placeholder:text-[color:var(--theme-text-secondary)] focus-visible:border-[var(--theme-accent-primary)]",
  textarea:
    "min-h-24 border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] text-[var(--theme-text-primary)] placeholder:text-[color:var(--theme-text-secondary)] focus-visible:border-[var(--theme-accent-primary)]",
  selectTrigger:
    "h-9 border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] text-[var(--theme-text-primary)] hover:bg-[color:var(--theme-bg-hover)] focus:border-[var(--theme-accent-primary)]",
  tabButton:
    "app-interactive-surface flex items-center gap-2 rounded-xl border border-[color:color-mix(in_srgb,var(--theme-border-primary)_62%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_66%,transparent)] px-3 py-2 text-left transition-all duration-200",
  tabButtonActive:
    "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_26%,var(--theme-border-primary)_74%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,var(--theme-bg-secondary)_92%)] shadow-[0_0_0_1px_color-mix(in_srgb,var(--theme-accent-primary)_6%,transparent)]",
  tabButtonIdle:
    "text-[color:var(--theme-text-secondary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)] hover:text-[color:var(--theme-text-primary)]",
  toggleRow:
    "app-interactive-surface flex w-full items-center gap-2 rounded-xl border border-[color:color-mix(in_srgb,var(--theme-border-primary)_62%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_66%,transparent)] px-3 py-2.5 text-left text-[color:var(--theme-text-primary)] transition-all duration-200 hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]",
};

export interface ConnectionEditorLabels {
  basic: string;
  cancel: string;
  reset: string;
  authentication: string;
  authMode: string;
  authPassword: string;
  authPrivateKey: string;
  authKeyboardInteractive: string;
  authWindowsPassword: string;
  authPasswordHint: string;
  authPrivateKeyHint: string;
  authKeyboardInteractiveHint: string;
  common: string;
  display: string;
  fullscreen: string;
  host: string;
  localDrives: string;
  mapClipboard: string;
  mosh: string;
  moshSshPort: string;
  moshPredictMode: string;
  moshServerCommand: string;
  moshUdpPortRange: string;
  name: string;
  password: string;
  keyPassphrase: string;
  keyPassphrasePlaceholder: string;
  port: string;
  privateKey: string;
  privateKeyPlaceholder: string;
  profileNotePlaceholder: string;
  proxy: string;
  protocolFirst: string;
  protocolHint: string;
  protocolListHint: string;
  protocolMOSH: string;
  protocolMOSHDesc: string;
  protocolRDP: string;
  protocolRDPDesc: string;
  protocolRlogin: string;
  protocolRloginDesc: string;
  protocolSSH: string;
  protocolSSHDesc: string;
  protocolSerial: string;
  protocolSerialDesc: string;
  protocolTelnet: string;
  protocolTelnetDesc: string;
  protocolVNC: string;
  protocolVNCDesc: string;
  general: string;
  options: string;
  expert: string;
  viewer: string;
  performance: string;
  proxyHost: string;
  proxyHostPlaceholder: string;
  proxyPassword: string;
  proxyPasswordPlaceholder: string;
  proxyPort: string;
  proxyType: string;
  proxyTypeNone: string;
  proxyUser: string;
  proxyUserPlaceholder: string;
  rdp: string;
  remark: string;
  resolution: string;
  rlogin: string;
  rdpAdminMode: string;
  rdpAudioMode: string;
  rdpBackupTargets: string;
  rdpColorDepth: string;
  rdpConnectTimeoutMs: string;
  rdpDynamicResize: string;
  rdpDomain: string;
  rdpHealthCheckMs: string;
  rdpLegacySecurity: string;
  rdpPrinterRedirect: string;
  rdpTargetFps: string;
  rdpTlsValidation: string;
  serial: string;
  serialDataBits: string;
  serialDtrOnConnect: string;
  serialFlowControl: string;
  serialLocalEcho: string;
  serialParity: string;
  serialRtsOnConnect: string;
  serialStopBits: string;
  titleCreate: string;
  titleEdit: string;
  smartAcceleration: string;
  ssh: string;
  sshGeneral: string;
  sshAuth: string;
  sshNetwork: string;
  sshAgentForward: string;
  sshCompression: string;
  sshKeepaliveSeconds: string;
  sshStrictHostKey: string;
  sshX11Forward: string;
  startupCommand: string;
  startupCommandPlaceholder: string;
  telnet: string;
  terminal: string;
  terminalEncoding: string;
  terminalType: string;
  tunnel: string;
  tunnelEnabled: string;
  tunnelHost: string;
  tunnelPort: string;
  username: string;
  vnc: string;
  required: string;
  sectionHintRDP: string;
  sectionHintRlogin: string;
  sectionHintSSH: string;
  sectionHintSSHGeneral: string;
  sectionHintSSHAuth: string;
  sectionHintSSHNetwork: string;
  sectionHintMOSH: string;
  sectionHintSerial: string;
  sectionHintTelnet: string;
  sectionHintTerminal: string;
  sectionHintVNC: string;
  authInteractivePasswordPlaceholder: string;
  authDeferredPasswordPlaceholder: string;
  legacyPasswordDeferredPlaceholder: string;
  legacyStartupCommandPlaceholder: string;
  legacyRemarkPlaceholder: string;
  serialHostPlaceholder: string;
  serialRemarkPlaceholder: string;
  serialParityNone: string;
  serialParityOdd: string;
  serialParityEven: string;
  serialParityMark: string;
  serialParitySpace: string;
  serialFlowControlNone: string;
  moshClientDetected: string;
  moshClientMissing: string;
  moshClientDetectedPath: string;
  moshClientResolved: string;
  moshClientInstallHint: string;
  moshPasswordPlaceholder: string;
  moshPrivateKeyPlaceholder: string;
  moshPredictAdaptive: string;
  moshPredictAlways: string;
  moshPredictNever: string;
  moshServerCommandPlaceholder: string;
  moshUdpPortRangePlaceholder: string;
  vncParameterSearch: string;
  vncParameterSearchPlaceholder: string;
  vncResetSection: string;
  vncNoMatchingParams: string;
  vncModified: string;
  vncDefaultState: string;
  save: string;
}

export interface ProtocolSectionProps {
  draft: ConnectionConfigDraft;
  setDraft: DraftSetter;
  profile: ConnectionProfile | null;
  labels: ConnectionEditorLabels;
  checkboxClassName: string;
  isEnglish: boolean;
}

interface EditorCardProps {
  title: string;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}

export function EditorCard({
  title,
  icon: Icon,
  children,
  className,
}: EditorCardProps) {
  return (
    <section className={cn(connectionEditorUi.card, className)}>
      <div className={connectionEditorUi.cardTitle}>
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        <span>{title}</span>
      </div>
      <div className="mt-2.5 space-y-3">{children}</div>
    </section>
  );
}

interface EditorFieldProps {
  label: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function RequiredMark() {
  return (
    <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-[color:color-mix(in_srgb,var(--theme-warning)_42%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_16%,transparent)] px-1 text-[10px] font-bold leading-none text-[color:var(--theme-warning)] align-middle">
      *
    </span>
  );
}

export function EditorField({
  label,
  required = false,
  className,
  children,
}: EditorFieldProps) {
  return (
    <label className={cn("space-y-1.5", className)}>
      <span className={connectionEditorTypography.label}>
        {label}
        {required ? <RequiredMark /> : null}
      </span>
      {children}
    </label>
  );
}

interface EditorChoiceButtonProps {
  active: boolean;
  label: string;
  onClick: () => void;
  icon?: LucideIcon;
  className?: string;
}

export function EditorChoiceButton({
  active,
  label,
  onClick,
  icon: Icon,
  className,
}: EditorChoiceButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        connectionEditorUi.tabButton,
        active
          ? connectionEditorUi.tabButtonActive
          : connectionEditorUi.tabButtonIdle,
        className,
      )}
    >
      {Icon ? (
        <span className="app-surface-card flex h-6 w-6 items-center justify-center rounded-lg border-transparent text-[color:var(--theme-text-secondary)] shadow-none">
          <Icon className="h-3.5 w-3.5" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[color:var(--theme-text-primary)]">
        {label}
      </span>
      {active ? (
        <Check
          className="h-3.5 w-3.5 text-[color:var(--theme-accent-primary)]"
          strokeWidth={2.5}
        />
      ) : null}
    </button>
  );
}

interface EditorToggleProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
}

export function EditorToggle({ label, checked, onToggle }: EditorToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={connectionEditorUi.toggleRow}
    >
      <span className="text-[13px] font-medium text-[color:var(--theme-text-primary)]">
        {label}
      </span>
      <span
        className={cn(
          "rounded-full border px-2 py-0.5 text-[11px]",
          checked
            ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_45%,transparent)] bg-[color:var(--theme-accent-primary)] text-[color:var(--theme-bg-primary)]"
            : "app-surface-dense border-[color:var(--theme-border-primary)] text-[color:var(--theme-text-secondary)]",
        )}
      >
        {checked ? "On" : "Off"}
      </span>
    </button>
  );
}
