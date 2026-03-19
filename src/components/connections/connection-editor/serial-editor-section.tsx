"use client";

import { cn } from "@utils/cn";
import { Input } from "@components/ui/input";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import {
  connectionEditorTypography,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";

interface SerialEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

export function SerialEditorSection({ draft, setDraft, labels, isEnglish, checkboxClassName }: SerialEditorSectionProps) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.name}<RequiredMark /></span>
          <Input value={draft.name} onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))} placeholder="console-com3" />
        </label>

        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.host}<RequiredMark /></span>
          <Input value={draft.host} onChange={(e) => setDraft((prev) => ({ ...prev, host: e.target.value }))} placeholder={isEnglish ? "Device path: COM3 or /dev/ttyUSB0" : "设备路径：COM3 或 /dev/ttyUSB0"} />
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
          <span className={connectionEditorTypography.label}>{labels.terminalEncoding}</span>
          <Select value={draft.terminalEncoding} onValueChange={(value) => setDraft((prev) => ({ ...prev, terminalEncoding: value }))}>
            <SelectTrigger className="h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="utf-8">UTF-8</SelectItem>
              <SelectItem value="gbk">GBK</SelectItem>
              <SelectItem value="ascii">ASCII</SelectItem>
              <SelectItem value="latin1">Latin-1</SelectItem>
            </SelectContent>
          </Select>
        </label>
      </div>

      <div className="border-t border-[var(--theme-border)] pt-4">
        <h4 className={cn("mb-3", connectionEditorTypography.sectionTitle, "text-[var(--theme-text-primary)]")}>{labels.serial}</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.serialDataBits}</span>
            <Select value={String(draft.serialDataBits)} onValueChange={(value) => setDraft((prev) => ({ ...prev, serialDataBits: Number(value) as typeof prev.serialDataBits }))}>
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="5">5</SelectItem>
                <SelectItem value="6">6</SelectItem>
                <SelectItem value="7">7</SelectItem>
                <SelectItem value="8">8</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.serialStopBits}</span>
            <Select value={draft.serialStopBits} onValueChange={(value) => setDraft((prev) => ({ ...prev, serialStopBits: value as typeof prev.serialStopBits }))}>
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1</SelectItem>
                <SelectItem value="1.5">1.5</SelectItem>
                <SelectItem value="2">2</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.serialParity}</span>
            <Select value={draft.serialParity} onValueChange={(value) => setDraft((prev) => ({ ...prev, serialParity: value as typeof prev.serialParity }))}>
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{isEnglish ? "None" : "无"}</SelectItem>
                <SelectItem value="odd">{isEnglish ? "Odd" : "奇校验"}</SelectItem>
                <SelectItem value="even">{isEnglish ? "Even" : "偶校验"}</SelectItem>
                <SelectItem value="mark">{isEnglish ? "Mark" : "标记"}</SelectItem>
                <SelectItem value="space">{isEnglish ? "Space" : "空格"}</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5">
            <span className={connectionEditorTypography.label}>{labels.serialFlowControl}</span>
            <Select value={draft.serialFlowControl} onValueChange={(value) => setDraft((prev) => ({ ...prev, serialFlowControl: value as typeof prev.serialFlowControl }))}>
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{isEnglish ? "None" : "无"}</SelectItem>
                <SelectItem value="xon-xoff">XON/XOFF</SelectItem>
                <SelectItem value="rts-cts">RTS/CTS</SelectItem>
                <SelectItem value="dsr-dtr">DSR/DTR</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.remark}</span>
            <Input value={draft.remark} onChange={(e) => setDraft((prev) => ({ ...prev, remark: e.target.value }))} placeholder={isEnglish ? "Serial console note" : "串口控制台备注"} />
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input type="checkbox" checked={draft.serialLocalEcho} onChange={(e) => setDraft((prev) => ({ ...prev, serialLocalEcho: e.target.checked }))} className={checkboxClassName} />
            <span>{labels.serialLocalEcho}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input type="checkbox" checked={draft.serialRtsOnConnect} onChange={(e) => setDraft((prev) => ({ ...prev, serialRtsOnConnect: e.target.checked }))} className={checkboxClassName} />
            <span>{labels.serialRtsOnConnect}</span>
          </label>

          <label className={cn("inline-flex items-center gap-2", connectionEditorTypography.body, "text-[var(--theme-text-primary)]")}>
            <input type="checkbox" checked={draft.serialDtrOnConnect} onChange={(e) => setDraft((prev) => ({ ...prev, serialDtrOnConnect: e.target.checked }))} className={checkboxClassName} />
            <span>{labels.serialDtrOnConnect}</span>
          </label>
        </div>
      </div>
    </div>
  );
}
