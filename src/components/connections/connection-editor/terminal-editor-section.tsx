import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import {
  connectionEditorUi,
  EditorCard,
  EditorField,
  type ProtocolSectionProps,
} from "./shared";
import { TERMINAL_ENCODING_OPTIONS, TERMINAL_TYPE_OPTIONS } from "./terminal-option-data";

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
              {TERMINAL_ENCODING_OPTIONS.terminal.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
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
              {TERMINAL_TYPE_OPTIONS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </EditorField>
      </div>
    </EditorCard>
  );
}
