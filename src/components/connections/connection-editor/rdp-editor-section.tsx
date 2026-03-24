import { cn } from "@utils/cn";
import { Input } from "@components/ui/input";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import { useHostEnvironmentStore } from "@stores/system/use-host-environment-store";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import {
  connectionEditorTypography,
  RequiredMark,
  type SectionId,
  type ProtocolSectionProps,
} from "./shared";

interface RdpEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

const RDP_RESOLUTION_OPTIONS = [
  { value: "1024x768", label: "1024 x 768" },
  { value: "1280x720", label: "1280 x 720" },
  { value: "1280x800", label: "1280 x 800" },
  { value: "1280x1024", label: "1280 x 1024" },
  { value: "1366x768", label: "1366 x 768" },
  { value: "1440x900", label: "1440 x 900" },
  { value: "1600x900", label: "1600 x 900" },
  { value: "1680x1050", label: "1680 x 1050" },
  { value: "1920x1080", label: "1920 x 1080" },
  { value: "1920x1200", label: "1920 x 1200" },
  { value: "2560x1440", label: "2560 x 1440" },
  { value: "3840x2160", label: "3840 x 2160" },
] as const;

export function RdpEditorSection(props: RdpEditorSectionProps) {
  const { draft, setDraft, labels, checkboxClassName, isEnglish } = props;
  const rdpCredSsp = useHostEnvironmentStore(
    (state) => state.environment.hostCapabilities.rdpCredSsp,
  );

  return (
    <div className="space-y-4">
      {!rdpCredSsp ? (
        <div className="rounded-xl border border-[color:color-mix(in_srgb,var(--theme-warning)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_10%,transparent)] px-3 py-2.5 text-xs leading-5 text-[color:var(--theme-text-primary)]">
          <div className="font-medium">
            {isEnglish
              ? "This host cannot use Windows CredSSP / NLA as a local RDP client."
              : "当前宿主无法以本地 RDP 客户端方式使用 Windows CredSSP / NLA。"}
          </div>
          <div className="mt-1 text-[color:var(--theme-text-secondary)]">
            {isEnglish
              ? "MShellX will fall back to non-CredSSP negotiation on this machine. If the remote server requires strict NLA, use the Windows host build."
              : "MShellX 会在当前机器上回退到非 CredSSP 协商；如果远端服务器强制要求 NLA，请使用 Windows 宿主版本。"}
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.name}<RequiredMark /></span>
          <Input
            value={draft.name}
            onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="windows-admin"
          />
        </label>

        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.host}<RequiredMark /></span>
          <Input
            value={draft.host}
            onChange={(e) => setDraft((prev) => ({ ...prev, host: e.target.value }))}
            placeholder="10.10.0.20"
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
          <span className={connectionEditorTypography.label}>{labels.resolution}</span>
          <Select
            value={draft.rdpResolution}
            onValueChange={(value) => setDraft((prev) => ({ ...prev, rdpResolution: value }))}
          >
            <SelectTrigger className="h-10">
              <SelectValue placeholder={isEnglish ? "Select resolution" : "选择分辨率"} />
            </SelectTrigger>
            <SelectContent>
              {RDP_RESOLUTION_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="space-y-1.5 sm:col-span-2">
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
            <Input value={labels.authWindowsPassword} readOnly />
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.username}<RequiredMark /></span>
            <Input
              value={draft.username}
              onChange={(e) => setDraft((prev) => ({ ...prev, username: e.target.value }))}
              placeholder="Administrator"
            />
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.password}</span>
            <Input
              type="password"
              value={draft.password}
              onChange={(e) => setDraft((prev) => ({ ...prev, password: e.target.value }))}
              placeholder={isEnglish ? "Store password for direct sign-in" : "保存密码用于直接登录"}
            />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.rdpDomain}</span>
            <Input value={draft.rdpDomain} onChange={(e) => setDraft((prev) => ({ ...prev, rdpDomain: e.target.value }))} placeholder={isEnglish ? "Windows domain" : "Windows 域"} />
          </label>
        </div>
      </div>

      <div className="border-t border-[var(--theme-border)] pt-4">
        <h4 className={cn("mb-3", connectionEditorTypography.sectionTitle, "text-[var(--theme-text-primary)]")}>{labels.display}</h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.rdpColorDepth}</span>
            <Select value={draft.rdpColorDepth} onValueChange={(value) => setDraft((prev) => ({ ...prev, rdpColorDepth: value as typeof prev.rdpColorDepth }))}>
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="16">16-bit</SelectItem>
                <SelectItem value="24">24-bit</SelectItem>
                <SelectItem value="32">32-bit</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.rdpAudioMode}</span>
            <Select value={draft.rdpAudioMode} onValueChange={(value) => setDraft((prev) => ({ ...prev, rdpAudioMode: value as typeof prev.rdpAudioMode }))}>
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="redirect">{isEnglish ? "Redirect remote audio" : "重定向远端音频"}</SelectItem>
                <SelectItem value="local">{isEnglish ? "Play on server" : "在远端播放"}</SelectItem>
                <SelectItem value="mute">{isEnglish ? "Mute" : "静音"}</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input
              type="checkbox"
              checked={draft.rdpFullscreen}
              onChange={(e) => setDraft((prev) => ({ ...prev, rdpFullscreen: e.target.checked }))}
              className={checkboxClassName}
            />
            <span>{labels.fullscreen}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input
              type="checkbox"
              checked={draft.rdpMapClipboard}
              onChange={(e) => setDraft((prev) => ({ ...prev, rdpMapClipboard: e.target.checked }))}
              className={checkboxClassName}
            />
            <span>{labels.mapClipboard}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input
              type="checkbox"
              checked={draft.rdpLocalDrives}
              onChange={(e) => setDraft((prev) => ({ ...prev, rdpLocalDrives: e.target.checked }))}
              className={checkboxClassName}
            />
            <span>{labels.localDrives}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input
              type="checkbox"
              checked={draft.rdpSmartAcceleration}
              onChange={(e) => setDraft((prev) => ({ ...prev, rdpSmartAcceleration: e.target.checked }))}
              className={checkboxClassName}
            />
            <span>{labels.smartAcceleration}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input
              type="checkbox"
              checked={draft.rdpAdminMode}
              onChange={(e) => setDraft((prev) => ({ ...prev, rdpAdminMode: e.target.checked }))}
              className={checkboxClassName}
            />
            <span>{labels.rdpAdminMode}</span>
          </label>
        </div>
      </div>
    </div>
  );
}
