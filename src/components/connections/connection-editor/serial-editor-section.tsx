"use client";

import { useEffect, useState } from "react";
import { cn } from "@utils/cn";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { defaultPortByProtocol } from "@models/connections/connection-tree";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import { ensureApiValue } from "@services/client/tauri-client";
import { listSerialPorts, type SerialPortItem } from "@services/api/connections";
import {
  connectionEditorTypography,
  RequiredMark,
  type ProtocolSectionProps,
  type SectionId,
} from "./shared";
import { TERMINAL_ENCODING_OPTIONS } from "./terminal-option-data";

interface SerialEditorSectionProps extends ProtocolSectionProps {
  activeSection: SectionId;
}

export function SerialEditorSection({ draft, setDraft, labels, checkboxClassName }: SerialEditorSectionProps) {
  const [ports, setPorts] = useState<SerialPortItem[]>([]);
  const [loadingPorts, setLoadingPorts] = useState(false);

  useEffect(() => {
    let active = true;
    const run = async () => {
      setLoadingPorts(true);
      try {
        const detected = ensureApiValue(await listSerialPorts());
        if (active) {
          setPorts(detected);
        }
      } catch {
        if (active) {
          setPorts([]);
        }
      } finally {
        if (active) {
          setLoadingPorts(false);
        }
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, []);

  const selectedDetectedPort = ports.some((item) => item.path === draft.host)
    ? draft.host
    : "__manual__";

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.name}<RequiredMark /></span>
          <Input
            value={draft.name}
            onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
            placeholder={labels.serialNamePlaceholder}
          />
        </label>

        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.host}<RequiredMark /></span>
          <Input value={draft.host} onChange={(e) => setDraft((prev) => ({ ...prev, host: e.target.value }))} placeholder={labels.serialHostPlaceholder} />
        </label>

        <label className="space-y-1.5 sm:col-span-2">
          <span className={connectionEditorTypography.label}>{labels.serialDetectedPorts}</span>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedDetectedPort}
              onValueChange={(value) => {
                if (value !== "__manual__") {
                  setDraft((prev) => ({ ...prev, host: value }));
                }
              }}
            >
              <SelectTrigger className="h-10 min-w-[260px] flex-1">
                <SelectValue placeholder={labels.serialSelectDetectedPort} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__manual__">{labels.serialSelectDetectedPort}</SelectItem>
                {ports.map((item) => (
                  <SelectItem key={item.path} value={item.path}>
                    {item.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingPorts}
              onClick={async () => {
                setLoadingPorts(true);
                try {
                  const detected = ensureApiValue(await listSerialPorts());
                  setPorts(detected);
                } catch {
                  setPorts([]);
                } finally {
                  setLoadingPorts(false);
                }
              }}
            >
              {labels.serialRefreshPorts}
            </Button>
          </div>
          {ports.length === 0 ? (
            <p className="text-xs text-[var(--theme-text-secondary)]">
              {labels.serialNoPortsDetected}
            </p>
          ) : null}
        </label>

        <label className="space-y-1.5">
          <span className={connectionEditorTypography.label}>{labels.port}</span>
          <Input
            type="number"
            min={1}
            max={4000000}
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
              {TERMINAL_ENCODING_OPTIONS.serial.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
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
                <SelectItem value="none">{labels.serialParityNone}</SelectItem>
                <SelectItem value="odd">{labels.serialParityOdd}</SelectItem>
                <SelectItem value="even">{labels.serialParityEven}</SelectItem>
                <SelectItem value="mark">{labels.serialParityMark}</SelectItem>
                <SelectItem value="space">{labels.serialParitySpace}</SelectItem>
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
                <SelectItem value="none">{labels.serialFlowControlNone}</SelectItem>
                <SelectItem value="xon-xoff">XON/XOFF</SelectItem>
                <SelectItem value="rts-cts">RTS/CTS</SelectItem>
                <SelectItem value="dsr-dtr">DSR/DTR</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className={connectionEditorTypography.label}>{labels.remark}</span>
            <Input value={draft.remark} onChange={(e) => setDraft((prev) => ({ ...prev, remark: e.target.value }))} placeholder={labels.serialRemarkPlaceholder} />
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
