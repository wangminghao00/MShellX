import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import { connectionEditorTypography, type ProtocolSectionProps } from "./shared";

export function TerminalEditorSection({ draft, setDraft, labels }: ProtocolSectionProps) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-1.5">
        <span className={connectionEditorTypography.label}>{labels.terminalEncoding}</span>
        <Select
          value={draft.terminalEncoding}
          onValueChange={(value) => setDraft((prev) => ({ ...prev, terminalEncoding: value }))}
        >
          <SelectTrigger className="h-10">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="utf-8">UTF-8</SelectItem>
            <SelectItem value="gbk">GBK</SelectItem>
            <SelectItem value="gb18030">GB18030</SelectItem>
            <SelectItem value="latin1">Latin-1</SelectItem>
          </SelectContent>
        </Select>
      </label>

      <label className="space-y-1.5">
        <span className={connectionEditorTypography.label}>{labels.terminalType}</span>
        <Select
          value={draft.terminalType}
          onValueChange={(value) => setDraft((prev) => ({ ...prev, terminalType: value }))}
        >
          <SelectTrigger className="h-10">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="xterm-256color">xterm-256color</SelectItem>
            <SelectItem value="xterm">xterm</SelectItem>
            <SelectItem value="vt100">vt100</SelectItem>
            <SelectItem value="ansi">ansi</SelectItem>
          </SelectContent>
        </Select>
      </label>
      </div>
    </div>
  );
}
