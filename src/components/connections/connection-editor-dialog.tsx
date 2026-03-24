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

  const resolvedActiveSection = sections.some(
    (item) => item.id === activeSection,
  )
    ? activeSection
    : (sections[0]?.id ?? defaultSectionByProtocol(draft.protocol));

  const inputClassName = cn(
    `h-10 w-full rounded-lg border px-3 outline-none transition-all ${connectionEditorTypography.body}`,
    "border-[var(--theme-border)] bg-[var(--theme-bg-secondary)]",
    "text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-tertiary)]",
    "focus:border-[var(--theme-accent-primary)] focus:ring-1 focus:ring-[var(--theme-accent-primary)]",
    "hover:border-[var(--theme-border-hover)]",
  );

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

  const protocolSectionProps = {
    activeSection: resolvedActiveSection,
    draft,
    setDraft,
    labels: labels as ConnectionEditorLabels,
    inputClassName,
    checkboxClassName,
    isEnglish,
  };

  return (
    <DialogContent
      showClose={false}
      className="app-surface-overlay flex h-[82vh] max-h-[82vh] w-[94vw] max-w-[min(1200px,94vw)] flex-col overflow-hidden border border-[var(--theme-border)] p-0 text-[var(--theme-text-primary)] sm:w-[88vw] xl:w-[80vw]"
    >
      <DialogTitle className="sr-only">
        {editingConfig ? labels.titleEdit : labels.titleCreate}
      </DialogTitle>
      <DialogDescription className="sr-only">
        {isEnglish
          ? "Configure protocol settings and save the connection profile."
          : "配置协议参数并保存连接配置。"}
      </DialogDescription>

      <div className="min-h-0 flex-1 overflow-hidden p-5">
        <AnimatedFadeIn className="grid h-full min-h-0 grid-cols-1 gap-4 xl:grid-cols-[18rem_minmax(0,1fr)]">
          <aside className="app-surface-dense overflow-y-auto rounded-[18px] px-3 py-3 xl:rounded-[20px]">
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
                "mt-1",
                connectionEditorTypography.hint,
                "text-[var(--theme-text-secondary)]",
              )}
            >
              {labels.protocolListHint}
            </p>

            <div className="mt-3 space-y-2">
              {protocols.map((protocol) => {
                const Icon = protocol.icon;
                const active = draft.protocol === protocol.id;
                return (
                  <button
                    key={protocol.id}
                    type="button"
                    onClick={() => switchProtocol(protocol.id)}
                    className={cn(
                      "group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-all duration-200",
                      active
                        ? "border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_28%,var(--theme-border-primary)_72%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-secondary)_90%)]"
                        : "border border-transparent hover:bg-[color:var(--theme-bg-hover)]",
                    )}
                  >
                    <div
                      className={cn(
                        "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-all",
                        active
                          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_28%,var(--theme-border-primary)_72%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,var(--theme-bg-secondary)_88%)] text-[color:var(--theme-accent-primary)]"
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
                          "mt-0.5 truncate text-[var(--theme-text-secondary)]",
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
          </aside>

          <section className="min-h-0 min-w-0 overflow-y-auto pt-1 xl:pt-0">
            <div className="flex flex-col gap-3 border-b border-[var(--theme-border)] px-1 pb-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p
                  className={cn(
                    "text-[var(--theme-text-primary)]",
                    connectionEditorTypography.sectionTitle,
                  )}
                >
                  {protocols.find((item) => item.id === draft.protocol)
                    ?.label ?? draft.protocol.toUpperCase()}
                </p>
                <p
                  className={cn(
                    "mt-1 text-[var(--theme-text-secondary)]",
                    connectionEditorTypography.hint,
                  )}
                >
                  {labels.protocolHint}
                </p>
              </div>
              <div className="grid gap-2 sm:grid-flow-col sm:auto-cols-fr">
                {sections.map((section) => {
                  const Icon = section.icon;
                  return (
                    <EditorChoiceButton
                      key={section.id}
                      active={resolvedActiveSection === section.id}
                      label={section.label}
                      icon={Icon}
                      onClick={() => setActiveSection(section.id)}
                      className="min-w-[8rem]"
                    />
                  );
                })}
              </div>
            </div>

            <div className="pt-4">
              <p
                className={cn(
                  "mb-5",
                  connectionEditorTypography.hint,
                  "text-[var(--theme-text-secondary)]",
                )}
              >
                {sectionTitle}
              </p>

              {resolvedActiveSection === "proxy" ? (
                <ProxyEditorSection {...protocolSectionProps} />
              ) : (
                <ActiveProtocolSection {...protocolSectionProps} />
              )}
            </div>
          </section>
        </AnimatedFadeIn>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-[var(--theme-border)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_75%,transparent)] px-5 py-3">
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
