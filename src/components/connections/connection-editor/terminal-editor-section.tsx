import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import {
  connectionEditorUi,
  EditorCard,
  EditorField,
  type ProtocolSectionProps,
} from "./shared";

export function TerminalEditorSection({ draft, setDraft, labels }: ProtocolSectionProps) {
  return (
    <EditorCard title={labels.terminal}>
      <div className={connectionEditorUi.fieldGrid}>
        <EditorField label={labels.terminalEncoding}>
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
        </EditorField>

        <EditorField label={labels.terminalType}>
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
        </EditorField>
      </div>
    </EditorCard>
  );
}
