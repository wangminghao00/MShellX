"use client";

import { useEffect, useMemo, useState, type ReactElement } from "react";
import { RotateCcw } from "lucide-react";
import { toast } from "@components/ui/notify";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import { defaultPortByProtocol, isConfigNode } from "@models/connections/connection-tree";
import { cn } from "@utils/cn";
import type { ConnectionProfile } from "@models/connections/connection-profile";
import type {
  ConnectionConfigDraft,
  ConnectionNode,
  ConnectionProtocol,
} from "@models/connections/connection-types";
import {
  getConnectionCapabilityRegistry,
  getConnectionProfile,
} from "@services/api/connections";
import { ensureApiValue } from "@services/client/tauri-client";
import type { ProtocolCapabilityRegistry } from "@models/connections/connection-capabilities";
import { LegacyShellEditorSection } from "./connection-editor/legacy-shell-editor-section";
import { MoshEditorSection } from "./connection-editor/mosh-editor-section";
import { RdpEditorSection } from "./connection-editor/rdp-editor-section";
import { SerialEditorSection } from "./connection-editor/serial-editor-section";
import { SshEditorSection } from "./connection-editor/ssh-editor-section";
import { ProxyEditorSection } from "./connection-editor/proxy-editor-section";
import {
  clampConnectionPort,
  connectionEditorSaveIcon as SaveIcon,
  createConnectionEditorLabels,
  createDraftFromNode,
  createDraftFromProfile,
  createProtocolItems,
  createSectionItems,
  defaultSectionByProtocol,
  normalizeSubmitDraft,
  resolveSectionHint,
  type ProtocolItem,
  type SectionItem,
} from "./connection-editor/connection-editor-dialog-data";
import {
  connectionEditorTypography,
  type ConnectionEditorLabels,
  EditorChoiceButton,
  type ProtocolSectionProps,
  type SectionId,
} from "./connection-editor/shared";
import {
  getVisibleVncParamKeys,
  isVncParamModified,
  resetVisibleVncParams,
  VncEditorSection,
} from "./connection-editor/vnc-editor-section";

type ProtocolSectionComponentProps = ProtocolSectionProps & {
  activeSection: SectionId;
};

const PROTOCOL_SECTION_COMPONENT: Record<
  ConnectionProtocol,
  (props: ProtocolSectionComponentProps) => ReactElement
> = {
  ssh: SshEditorSection,
  mosh: MoshEditorSection,
  telnet: LegacyShellEditorSection,
  rlogin: LegacyShellEditorSection,
  serial: SerialEditorSection,
  rdp: RdpEditorSection,
  vnc: VncEditorSection,
};

interface ConnectionEditorDialogProps {
  open: boolean;
  node: ConnectionNode | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (draft: ConnectionConfigDraft) => void;
}

export function ConnectionEditorDialog(props: ConnectionEditorDialogProps) {
  const dialogKey = props.open
    ? `${props.node?.id ?? "new"}:${isConfigNode(props.node) ? props.node.updatedAt : "draft"}`
    : "closed";

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open ? (
        <ConnectionEditorDialogBody key={dialogKey} {...props} />
      ) : null}
    </Dialog>
  );
}

function ConnectionEditorDialogBody({
  node,
  onOpenChange,
  onSubmit,
}: ConnectionEditorDialogProps) {
  const { t } = useI18n();
  const editingConfig = isConfigNode(node) ? node : null;
  const [draft, setDraft] = useState<ConnectionConfigDraft>(() =>
    createDraftFromNode(editingConfig),
  );
  const [profile, setProfile] = useState<ConnectionProfile | null>(null);
  const [capabilityRegistry, setCapabilityRegistry] = useState<ProtocolCapabilityRegistry>([]);
  const [capabilityReady, setCapabilityReady] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionId>(
    defaultSectionByProtocol(editingConfig?.protocol ?? "ssh"),
  );

  useEffect(() => {
    let cancelled = false;
    void getConnectionCapabilityRegistry()
      .then(ensureApiValue)
      .then((registry) => {
        if (cancelled) return;
        setCapabilityRegistry(registry);
        setCapabilityReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setCapabilityRegistry([]);
        setCapabilityReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!editingConfig) {
      return;
    }

    let cancelled = false;
    void getConnectionProfile(editingConfig.id)
      .then(ensureApiValue)
      .then((nextProfile) => {
        if (cancelled) return;
        setProfile(nextProfile);
        setDraft(createDraftFromProfile(nextProfile));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [editingConfig]);

  const labels = useMemo(() => createConnectionEditorLabels(t), [t]);
  const protocols = useMemo<ProtocolItem[]>(
    () => createProtocolItems(labels),
    [labels],
  );
  const sections = useMemo<SectionItem[]>(
    () => createSectionItems(draft.protocol, labels, capabilityRegistry),
    [capabilityRegistry, draft.protocol, labels],
  );

  const resolvedActiveSection = sections.some((item) => item.id === activeSection)
    ? activeSection
    : (sections[0]?.id ?? defaultSectionByProtocol(draft.protocol));

  const checkboxClassName = cn(
    "h-4 w-4 rounded border border-[var(--theme-border)]",
    "accent-[var(--theme-accent-primary)]",
  );

  const switchProtocol = (protocol: ConnectionProtocol) => {
    setDraft((prev) => {
      if (prev.protocol === protocol) {
        return prev;
      }

      const previousDefaultPort = defaultPortByProtocol(prev.protocol);
      const nextDefaultPort = defaultPortByProtocol(protocol);
      const normalizedCurrentPort = clampConnectionPort(
        prev.port,
        previousDefaultPort,
        prev.protocol,
      );
      const shouldUseNextDefaultPort =
        !editingConfig || normalizedCurrentPort === previousDefaultPort;

      return {
        ...prev,
        protocol,
        port: shouldUseNextDefaultPort
          ? nextDefaultPort
          : clampConnectionPort(prev.port, nextDefaultPort, protocol),
      };
    });
    setActiveSection(defaultSectionByProtocol(protocol));
  };

  const submit = () => {
    if (!capabilityReady) {
      toast.error(labels.protocolHint);
      return;
    }
    const normalizedDraft = normalizeSubmitDraft(draft, labels, capabilityRegistry);
    if (!normalizedDraft) {
      toast.error(labels.required);
      return;
    }
    onSubmit(normalizedDraft);
  };

  const sectionTitle = resolveSectionHint(resolvedActiveSection, labels);
  const ActiveProtocolSection = PROTOCOL_SECTION_COMPONENT[draft.protocol];
  const activeProtocol = protocols.find((item) => item.id === draft.protocol);
  const visibleVncParamKeys = useMemo(
    () => (draft.protocol === "vnc" ? getVisibleVncParamKeys(resolvedActiveSection) : []),
    [draft.protocol, resolvedActiveSection],
  );
  const canResetVncSection = useMemo(
    () =>
      draft.protocol === "vnc" &&
      visibleVncParamKeys.some((paramKey) => isVncParamModified(draft, paramKey)),
    [draft, visibleVncParamKeys],
  );
  const protocolSectionProps = {
    activeSection: resolvedActiveSection,
    draft,
    setDraft,
    profile,
    labels: labels as ConnectionEditorLabels,
    checkboxClassName,
  };

  return (
    <DialogContent
      showClose={false}
      className="app-surface-overlay flex h-[min(660px,calc(100vh-3.5rem))] max-h-[calc(100vh-3.5rem)] !w-[calc(100vw-2.5rem)] !max-w-[934px] flex-col overflow-hidden rounded-[24px] border border-[color:var(--theme-border-primary)] p-0 text-[var(--theme-text-primary)] sm:h-[min(660px,calc(100vh-5rem))] sm:max-h-[calc(100vh-5rem)] sm:!w-[calc(100vw-5rem)] xl:h-[min(620px,calc(100vh-6rem))] xl:max-h-[calc(100vh-6rem)]"
      style={{
        boxShadow:
          "0 18px 40px color-mix(in srgb, var(--theme-shadow-color) 14%, transparent)",
      }}
    >
      <DialogTitle className="sr-only">
        {editingConfig ? labels.titleEdit : labels.titleCreate}
      </DialogTitle>
      <DialogDescription className="sr-only">{labels.protocolHint}</DialogDescription>

      <div className="min-h-0 flex-1 overflow-hidden p-3 sm:p-4">
        <div className="grid h-full min-h-0 gap-4 transition-[opacity,transform] duration-150 lg:grid-cols-[minmax(150px,168px)_minmax(0,1fr)]">
          <aside className="min-h-[13rem] max-h-[28vh] overflow-hidden rounded-[22px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_68%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_68%,transparent)] shadow-[0_8px_18px_color-mix(in_srgb,var(--theme-shadow-color)_6%,transparent)] backdrop-blur-[8px] lg:min-h-0 lg:max-h-none">
            <div className="min-h-0 h-full overflow-y-auto p-3 overscroll-contain">
              <div className="space-y-2">
                {protocols.map((protocol) => {
                  const Icon = protocol.icon;
                  const active = draft.protocol === protocol.id;

                  return (
                    <button
                      key={protocol.id}
                      type="button"
                      onClick={() => switchProtocol(protocol.id)}
                      className={cn(
                        "group flex w-full items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-all duration-200",
                        active
                          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_26%,var(--theme-border-primary)_74%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,var(--theme-bg-secondary)_92%)] shadow-[0_6px_14px_color-mix(in_srgb,var(--theme-accent-primary)_6%,transparent)]"
                          : "border-transparent hover:border-[color:var(--theme-border-primary)] hover:bg-[color:var(--theme-bg-hover)]",
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all",
                          active
                            ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_30%,var(--theme-border-primary)_70%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_15%,var(--theme-bg-secondary)_85%)] text-[color:var(--theme-accent-primary)]"
                            : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "truncate text-[var(--theme-text-primary)]",
                            connectionEditorTypography.sectionTitle,
                          )}
                        >
                          {protocol.label}
                        </p>
                      </div>
                      {active ? (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--theme-accent-primary)]" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          <section className="flex min-h-[16rem] min-w-0 flex-col overflow-hidden rounded-[22px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_68%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_66%,transparent)] shadow-[0_8px_18px_color-mix(in_srgb,var(--theme-shadow-color)_6%,transparent)] backdrop-blur-[8px]">
            <div className="border-b border-[color:var(--theme-border-primary)] px-4 py-3 sm:px-4">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "text-[var(--theme-text-primary)]",
                        connectionEditorTypography.sectionTitle,
                      )}
                    >
                      {activeProtocol?.label ?? draft.protocol.toUpperCase()}
                    </p>
                    <p
                      className={cn(
                        "mt-1 text-[var(--theme-text-secondary)]",
                        connectionEditorTypography.hint,
                      )}
                    >
                      {sectionTitle}
                    </p>
                  </div>
                  {draft.protocol === "vnc" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!canResetVncSection}
                      onClick={() => resetVisibleVncParams(setDraft, visibleVncParamKeys)}
                      className="shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      {labels.reset}
                    </Button>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  {sections.map((section) => {
                    const Icon = section.icon;
                    return (
                      <EditorChoiceButton
                        key={section.id}
                        active={resolvedActiveSection === section.id}
                        label={section.label}
                        icon={Icon}
                        onClick={() => setActiveSection(section.id)}
                        className="min-w-[7.25rem] flex-1 sm:flex-none"
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-scroll px-4 py-3 pr-2 overscroll-contain [scrollbar-gutter:stable] sm:px-4 sm:py-3.5 sm:pr-3">
              {resolvedActiveSection === "proxy" ? (
                <ProxyEditorSection {...protocolSectionProps} />
              ) : (
                <ActiveProtocolSection {...protocolSectionProps} />
              )}
            </div>
          </section>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 px-3 pb-3 pt-0 sm:px-4 sm:pb-4">
        <Button
          size="sm"
          variant="outline"
          onClick={() => onOpenChange(false)}
          className="min-w-[6.75rem]"
        >
          {labels.cancel}
        </Button>
        <Button size="sm" onClick={submit} className="min-w-[6.75rem]" disabled={!capabilityReady}>
          <SaveIcon className="h-4 w-4 shrink-0" />
          {labels.save}
        </Button>
      </div>
    </DialogContent>
  );
}
