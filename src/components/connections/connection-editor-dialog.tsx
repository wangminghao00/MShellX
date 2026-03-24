"use client";

import { useMemo, useState, type ReactElement } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { AnimatedFadeIn } from "@components/ui/animated";
import { defaultPortByProtocol, isConfigNode } from "@models/connections/connection-tree";
import { cn } from "@utils/cn";
import type {
  ConnectionConfigDraft,
  ConnectionNode,
  ConnectionProtocol,
} from "@models/connections/connection-types";
import { LegacyShellEditorSection } from "./connection-editor/legacy-shell-editor-section";
import { MoshEditorSection } from "./connection-editor/mosh-editor-section";
import { RdpEditorSection } from "./connection-editor/rdp-editor-section";
import { SerialEditorSection } from "./connection-editor/serial-editor-section";
import { SshEditorSection } from "./connection-editor/ssh-editor-section";
import {
  clampPort,
  connectionEditorSaveIcon as SaveIcon,
  createConnectionEditorLabels,
  createDraftFromNode,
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
import { ProxyEditorSection } from "./connection-editor/proxy-editor-section";
import { VncEditorSection } from "./connection-editor/vnc-editor-section";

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
  isEnglish: boolean;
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
  isEnglish,
  node,
  onOpenChange,
  onSubmit,
}: ConnectionEditorDialogProps) {
  const editingConfig = isConfigNode(node) ? node : null;
  const [draft, setDraft] = useState<ConnectionConfigDraft>(() =>
    createDraftFromNode(editingConfig),
  );
  const [activeSection, setActiveSection] = useState<SectionId>(
    defaultSectionByProtocol(editingConfig?.protocol ?? "ssh"),
  );

  const labels = useMemo(() => createConnectionEditorLabels(isEnglish), [isEnglish]);
  const protocols = useMemo<ProtocolItem[]>(
    () => createProtocolItems(labels),
    [labels],
  );
  const sections = useMemo<SectionItem[]>(
    () => createSectionItems(draft.protocol, labels),
    [draft.protocol, labels],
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
      const normalizedCurrentPort = clampPort(prev.port, previousDefaultPort);
      const shouldUseNextDefaultPort =
        !editingConfig || normalizedCurrentPort === previousDefaultPort;

      return {
        ...prev,
        protocol,
        port: shouldUseNextDefaultPort
          ? nextDefaultPort
          : clampPort(prev.port, nextDefaultPort),
      };
    });
    setActiveSection(defaultSectionByProtocol(protocol));
  };

  const submit = () => {
    const normalizedDraft = normalizeSubmitDraft(draft, labels);
    if (!normalizedDraft) {
      toast.error(labels.required);
      return;
    }
    onSubmit(normalizedDraft);
  };

  const sectionTitle = resolveSectionHint(resolvedActiveSection, labels);
  const ActiveProtocolSection = PROTOCOL_SECTION_COMPONENT[draft.protocol];
  const activeProtocol = protocols.find((item) => item.id === draft.protocol);
  const endpointSummary = draft.host.trim()
    ? draft.protocol === "serial"
      ? draft.host.trim()
      : `${draft.host.trim()}:${draft.port}`
    : "";
  const headerPills = [activeProtocol?.label, draft.name.trim(), endpointSummary].filter(
    (value): value is string => Boolean(value),
  );

  const protocolSectionProps = {
    activeSection: resolvedActiveSection,
    draft,
    setDraft,
    labels: labels as ConnectionEditorLabels,
    checkboxClassName,
    isEnglish,
  };

  return (
    <DialogContent
      showClose={false}
      className="app-surface-overlay flex h-[min(860px,calc(100vh-3rem))] max-h-[calc(100vh-3rem)] w-[min(1180px,calc(100vw-2.5rem))] max-w-none flex-col overflow-hidden rounded-[28px] border border-[color:var(--theme-border-primary)] p-0 text-[var(--theme-text-primary)] sm:h-[min(860px,calc(100vh-4.5rem))] sm:max-h-[calc(100vh-4.5rem)] sm:w-[min(1180px,calc(100vw-5rem))] xl:h-[min(840px,calc(100vh-5.5rem))] xl:max-h-[calc(100vh-5.5rem)]"
    >
      <DialogTitle className="sr-only">
        {editingConfig ? labels.titleEdit : labels.titleCreate}
      </DialogTitle>
      <DialogDescription className="sr-only">{labels.protocolHint}</DialogDescription>

      <div className="border-b border-[color:var(--theme-border-primary)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent),color-mix(in_srgb,var(--theme-bg-primary)_94%,transparent))] px-5 py-4 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p
              className={cn(
                "text-[var(--theme-text-primary)]",
                connectionEditorTypography.dialogTitle,
              )}
            >
              {editingConfig ? labels.titleEdit : labels.titleCreate}
            </p>
            <p
              className={cn(
                "mt-1 text-[var(--theme-text-secondary)]",
                connectionEditorTypography.hint,
              )}
            >
              {activeProtocol?.description ?? labels.protocolHint}
            </p>
          </div>

          {headerPills.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {headerPills.map((item, index) => (
                <span
                  key={`${item}-${index}`}
                  className="inline-flex max-w-full items-center rounded-full border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_26%,var(--theme-border-primary)_74%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-secondary)_90%)] px-3 py-1 text-xs font-medium text-[color:var(--theme-text-primary)]"
                >
                  <span className="truncate">{item}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden p-4 sm:p-5 xl:p-6">
        <AnimatedFadeIn className="grid h-full min-h-0 gap-5 lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]">
          <aside className="app-surface-dense min-h-[15rem] max-h-[34vh] overflow-hidden rounded-[24px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] lg:min-h-0 lg:max-h-none">
            <div className="border-b border-[color:var(--theme-border-primary)] px-4 py-4">
              <p
                className={cn(
                  "text-[var(--theme-text-primary)]",
                  connectionEditorTypography.sectionTitle,
                )}
              >
                {labels.protocolFirst}
              </p>
              <p
                className={cn(
                  "mt-1 text-[var(--theme-text-secondary)]",
                  connectionEditorTypography.hint,
                )}
              >
                {labels.protocolListHint}
              </p>
            </div>

            <div className="min-h-0 overflow-y-auto p-3 overscroll-contain">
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
                        "group flex w-full items-start gap-3 rounded-2xl border px-3 py-3 text-left transition-all duration-200",
                        active
                          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_30%,var(--theme-border-primary)_70%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,var(--theme-bg-secondary)_88%)] shadow-[0_10px_24px_color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)]"
                          : "border-transparent hover:border-[color:var(--theme-border-primary)] hover:bg-[color:var(--theme-bg-hover)]",
                      )}
                    >
                      <div
                        className={cn(
                          "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all",
                          active
                            ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_30%,var(--theme-border-primary)_70%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_15%,var(--theme-bg-secondary)_85%)] text-[color:var(--theme-accent-primary)]"
                            : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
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
                        <p
                          className={cn(
                            "mt-0.5 line-clamp-2 text-[var(--theme-text-secondary)]",
                            connectionEditorTypography.hint,
                          )}
                        >
                          {protocol.description}
                        </p>
                      </div>
                      {active ? (
                        <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--theme-accent-primary)]" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          <section className="app-surface-dense flex min-h-[18rem] min-w-0 flex-col overflow-hidden rounded-[24px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_74%,transparent)]">
            <div className="border-b border-[color:var(--theme-border-primary)] px-4 py-4 sm:px-5">
              <div className="space-y-4">
                <div className="min-w-0">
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
                        className="min-w-[7.75rem] flex-1 sm:flex-none"
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-scroll px-4 py-4 pr-2 overscroll-contain [scrollbar-gutter:stable] sm:px-5 sm:py-5 sm:pr-3">
              {resolvedActiveSection === "proxy" ? (
                <ProxyEditorSection {...protocolSectionProps} />
              ) : (
                <ActiveProtocolSection {...protocolSectionProps} />
              )}
            </div>
          </section>
        </AnimatedFadeIn>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-5 py-3 sm:px-6">
        <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
          {labels.cancel}
        </Button>
        <Button size="sm" onClick={submit}>
          <SaveIcon className="h-4 w-4" />
          {labels.save}
        </Button>
      </div>
    </DialogContent>
  );
}
