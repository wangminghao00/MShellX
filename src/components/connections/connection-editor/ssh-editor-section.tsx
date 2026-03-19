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
  RequiredMark,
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
    { value: "password", label: labels.authPassword, accent: isEnglish ? "Use account password" : "使用账号密码" },
    { value: "privateKey", label: labels.authPrivateKey, accent: isEnglish ? "Use PEM / key content" : "使用 PEM / 私钥内容" },
    { value: "keyboardInteractive", label: labels.authKeyboardInteractive, accent: isEnglish ? "Respond to keyboard challenge prompts" : "响应交互式挑战认证" },
  ] as const;
  const selectedAuthOption = authOptions.find((option) => option.value === draft.sshAuthMode) ?? authOptions[0];

  if (activeSection === "terminal") {
    return <TerminalEditorSection {...props} />;
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.name}<RequiredMark /></span>
          <Input
            value={draft.name}
            onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="prod-web-01"
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.host}<RequiredMark /></span>
          <Input
            value={draft.host}
            onChange={(e) => setDraft((prev) => ({ ...prev, host: e.target.value }))}
            placeholder="192.168.1.10"
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.port}</span>
          <Input
            type="number"
            min={1}
            max={65535}
            value={draft.port}
            onChange={(e) => setDraft((prev) => ({ ...prev, port: Number(e.target.value) }))}
            placeholder={String(defaultPortByProtocol(draft.protocol))}
          />
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.remark}</span>
          <Input
            value={draft.remark}
            onChange={(e) => setDraft((prev) => ({ ...prev, remark: e.target.value }))}
            placeholder={isEnglish ? "Profile note" : "配置备注"}
          />
        </label>
      </div>

      <div className="border-t border-[var(--theme-border)] pt-4">
        <h4 className={cn("mb-3", connectionEditorTypography.sectionTitle, "text-[var(--theme-text-primary)]")}>{labels.authentication}</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.authMode}</span>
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
            <p className="text-xs leading-5 text-[var(--theme-text-secondary)]">{selectedAuthOption.accent}</p>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.username}<RequiredMark /></span>
            <Input
              value={draft.username}
              onChange={(e) => setDraft((prev) => ({ ...prev, username: e.target.value }))}
              placeholder="root"
            />
          </label>

          {draft.sshAuthMode === "privateKey" ? (
            <>
              <label className="space-y-1.5 sm:col-span-2">
                <span className={connectionEditorTypography.label}>{labels.privateKey}</span>
                <Textarea
                  value={draft.privateKey}
                  onChange={(e) => setDraft((prev) => ({ ...prev, privateKey: e.target.value }))}
                  className="h-24 resize-y"
                  placeholder={isEnglish ? "Paste your private key" : "粘贴私钥内容"}
                />
              </label>
              <label className="space-y-1.5">
                <span className={connectionEditorTypography.label}>{isEnglish ? "Key Passphrase" : "私钥口令"}</span>
                <Input
                  type="password"
                  value={draft.privateKeyPassphrase}
                  onChange={(e) => setDraft((prev) => ({ ...prev, privateKeyPassphrase: e.target.value }))}
                  placeholder={isEnglish ? "Optional passphrase for encrypted key" : "加密私钥口令（可选）"}
                />
              </label>
            </>
          ) : (
            <label className="space-y-1.5">
              <span className={connectionEditorTypography.label}>{labels.password}</span>
              <Input
                type="password"
                value={draft.password}
                onChange={(e) => setDraft((prev) => ({ ...prev, password: e.target.value }))}
                placeholder={draft.sshAuthMode === "keyboardInteractive"
                  ? (isEnglish ? "Used to answer interactive prompts" : "用于回答交互认证提示")
                  : (isEnglish ? "Leave empty to use interactive password entry" : "留空时在连接阶段输入密码")}
              />
            </label>
          )}
        </div>
      </div>

      <div className="border-t border-[var(--theme-border)] pt-4">
        <h4 className={cn("mb-3", connectionEditorTypography.sectionTitle, "text-[var(--theme-text-primary)]")}>{isEnglish ? "Advanced" : "高级"}</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.terminalType}</span>
            <Input value={draft.terminalType} onChange={(e) => setDraft((prev) => ({ ...prev, terminalType: e.target.value }))} placeholder="xterm-256color" />
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.sshKeepaliveSeconds}</span>
            <Input type="number" min={0} max={3600} value={draft.sshKeepaliveSeconds} onChange={(e) => setDraft((prev) => ({ ...prev, sshKeepaliveSeconds: Number(e.target.value) }))} />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.startupCommand}</span>
            <Input value={draft.startupCommand} onChange={(e) => setDraft((prev) => ({ ...prev, startupCommand: e.target.value }))} placeholder={isEnglish ? "Command executed after login" : "登录后执行的命令"} />
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input type="checkbox" checked={draft.sshAgentForward} onChange={(e) => setDraft((prev) => ({ ...prev, sshAgentForward: e.target.checked }))} className={checkboxClassName} />
            <span>{labels.sshAgentForward}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input type="checkbox" checked={draft.sshCompression} onChange={(e) => setDraft((prev) => ({ ...prev, sshCompression: e.target.checked }))} className={checkboxClassName} />
            <span>{labels.sshCompression}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input type="checkbox" checked={draft.sshStrictHostKey} onChange={(e) => setDraft((prev) => ({ ...prev, sshStrictHostKey: e.target.checked }))} className={checkboxClassName} />
            <span>{labels.sshStrictHostKey}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input type="checkbox" checked={draft.sshX11Forward} onChange={(e) => setDraft((prev) => ({ ...prev, sshX11Forward: e.target.checked }))} className={checkboxClassName} />
            <span>{labels.sshX11Forward}</span>
          </label>
        </div>
      </div>
    </div>
  );
}
