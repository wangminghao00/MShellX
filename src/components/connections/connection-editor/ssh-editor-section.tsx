"use client";

import { cn } from "@utils/cn";
import { Input, Textarea } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import {
  connectionEditorTypography,
  connectionEditorUi,
  EditorCard,
  EditorField,
  type SectionId,
  type ProtocolSectionProps,
} from "./shared";
import { TerminalEditorSection } from "./terminal-editor-section";

interface SshEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

export function SshEditorSection(props: SshEditorSectionProps) {
  const { activeSection, draft, setDraft, labels, isEnglish, checkboxClassName } = props;

  const authOptions = [
    {
      value: "password",
      label: labels.authPassword,
      accent: isEnglish ? "Use account password" : "使用账号密码",
    },
    {
      value: "privateKey",
      label: labels.authPrivateKey,
      accent: isEnglish ? "Use PEM or private key content" : "使用 PEM 或私钥内容",
    },
    {
      value: "keyboardInteractive",
      label: labels.authKeyboardInteractive,
      accent: isEnglish
        ? "Respond to keyboard challenge prompts"
        : "响应交互式认证提示",
    },
  ] as const;
  const selectedAuthOption =
    authOptions.find((option) => option.value === draft.sshAuthMode) ?? authOptions[0];

  if (activeSection === "terminal") {
    return <TerminalEditorSection {...props} />;
  }

  return (
    <div className="space-y-4">
      <EditorCard title={labels.common}>
        <div className={connectionEditorUi.fieldGrid}>
          <EditorField label={labels.name} required className="md:col-span-2">
            <Input
              value={draft.name}
              onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="prod-web-01"
            />
          </EditorField>

          <EditorField label={labels.host} required>
            <Input
              value={draft.host}
              onChange={(event) => setDraft((prev) => ({ ...prev, host: event.target.value }))}
              placeholder="192.168.1.10"
            />
          </EditorField>

          <EditorField label={labels.port}>
            <Input
              type="number"
              min={1}
              max={65535}
              value={draft.port}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, port: Number(event.target.value) }))
              }
              placeholder={String(defaultPortByProtocol(draft.protocol))}
            />
          </EditorField>

          <EditorField label={labels.remark} className="md:col-span-2">
            <Input
              value={draft.remark}
              onChange={(event) => setDraft((prev) => ({ ...prev, remark: event.target.value }))}
              placeholder={isEnglish ? "Profile note" : "配置备注"}
            />
          </EditorField>
        </div>
      </EditorCard>

      <EditorCard title={labels.authentication}>
        <div className={connectionEditorUi.fieldGrid}>
          <EditorField label={labels.authMode} className="md:col-span-2">
            <Select
              value={draft.sshAuthMode}
              onValueChange={(value) =>
                setDraft((prev) => ({
                  ...prev,
                  sshAuthMode: value as typeof prev.sshAuthMode,
                }))
              }
            >
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {authOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs leading-5 text-[var(--theme-text-secondary)]">
              {selectedAuthOption.accent}
            </p>
          </EditorField>

          <EditorField label={labels.username} required>
            <Input
              value={draft.username}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, username: event.target.value }))
              }
              placeholder="root"
            />
          </EditorField>

          {draft.sshAuthMode === "privateKey" ? (
            <>
              <EditorField label={labels.privateKey} className="md:col-span-2">
                <Textarea
                  value={draft.privateKey}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, privateKey: event.target.value }))
                  }
                  className="min-h-28 resize-y"
                  placeholder={isEnglish ? "Paste your private key" : "粘贴私钥内容"}
                />
              </EditorField>

              <EditorField
                label={isEnglish ? "Key Passphrase" : "私钥口令"}
                className="md:col-span-2"
              >
                <Input
                  type="password"
                  value={draft.privateKeyPassphrase}
                  onChange={(event) =>
                    setDraft((prev) => ({
                      ...prev,
                      privateKeyPassphrase: event.target.value,
                    }))
                  }
                  placeholder={
                    isEnglish
                      ? "Optional passphrase for encrypted key"
                      : "加密私钥口令，可选"
                  }
                />
              </EditorField>
            </>
          ) : (
            <EditorField label={labels.password}>
              <Input
                type="password"
                value={draft.password}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, password: event.target.value }))
                }
                placeholder={
                  draft.sshAuthMode === "keyboardInteractive"
                    ? (isEnglish ? "Used to answer interactive prompts" : "用于回答交互式认证提示")
                    : (isEnglish
                        ? "Leave empty to use interactive password entry"
                        : "留空时在连接阶段输入密码")
                }
              />
            </EditorField>
          )}
        </div>
      </EditorCard>

      <EditorCard title={isEnglish ? "Advanced" : "高级"}>
        <div className={connectionEditorUi.fieldGrid}>
          <EditorField label={labels.terminalType}>
            <Input
              value={draft.terminalType}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, terminalType: event.target.value }))
              }
              placeholder="xterm-256color"
            />
          </EditorField>

          <EditorField label={labels.sshKeepaliveSeconds}>
            <Input
              type="number"
              min={0}
              max={3600}
              value={draft.sshKeepaliveSeconds}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  sshKeepaliveSeconds: Number(event.target.value),
                }))
              }
            />
          </EditorField>

          <EditorField label={labels.startupCommand} className="md:col-span-2">
            <Input
              value={draft.startupCommand}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, startupCommand: event.target.value }))
              }
              placeholder={isEnglish ? "Command executed after login" : "登录后执行的命令"}
            />
          </EditorField>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label
            className={cn(
              connectionEditorUi.toggleRow,
              connectionEditorTypography.body,
            )}
          >
            <input
              type="checkbox"
              checked={draft.sshAgentForward}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, sshAgentForward: event.target.checked }))
              }
              className={checkboxClassName}
            />
            <span>{labels.sshAgentForward}</span>
          </label>

          <label
            className={cn(
              connectionEditorUi.toggleRow,
              connectionEditorTypography.body,
            )}
          >
            <input
              type="checkbox"
              checked={draft.sshCompression}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, sshCompression: event.target.checked }))
              }
              className={checkboxClassName}
            />
            <span>{labels.sshCompression}</span>
          </label>

          <label
            className={cn(
              connectionEditorUi.toggleRow,
              connectionEditorTypography.body,
            )}
          >
            <input
              type="checkbox"
              checked={draft.sshStrictHostKey}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, sshStrictHostKey: event.target.checked }))
              }
              className={checkboxClassName}
            />
            <span>{labels.sshStrictHostKey}</span>
          </label>

          <label
            className={cn(
              connectionEditorUi.toggleRow,
              connectionEditorTypography.body,
            )}
          >
            <input
              type="checkbox"
              checked={draft.sshX11Forward}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, sshX11Forward: event.target.checked }))
              }
              className={checkboxClassName}
            />
            <span>{labels.sshX11Forward}</span>
          </label>
        </div>
      </EditorCard>
    </div>
  );
}
