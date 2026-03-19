"use client";

import type { CSSProperties } from "react";
import type { AppConfig } from "@models/config";
import { getTerminalFrameClasses, getTerminalPreviewTextStyle } from "./terminal-appearance";

interface TerminalPreviewProps {
  backgroundStyle: CSSProperties;
  fontFamily: AppConfig["terminalFontFamily"];
  fontPreviewStyle: CSSProperties;
  fontSize: number;
  accentColor: string;
}

export function TerminalPreview({
  backgroundStyle,
  fontPreviewStyle,
  fontSize,
  accentColor,
}: TerminalPreviewProps) {
  const frame = getTerminalFrameClasses();

  return (
    <div className="rounded-[18px] bg-transparent p-0">
      <div className="relative overflow-hidden rounded-[18px] border border-[color:var(--ws-card-border)] bg-[image:var(--ws-terminal-bg)] shadow-[var(--ws-card-soft-shadow)]">
        <div className="relative flex min-h-11 items-center gap-1.5 bg-transparent px-0 py-1">
          <div
            className="pointer-events-none absolute inset-y-0 left-24 right-24 top-0 rounded-t-[18px] opacity-50"
            style={{ background: "linear-gradient(180deg, color-mix(in srgb, var(--theme-text-primary) 6%, transparent), transparent 72%)" }}
          />
          <div className="app-surface-card flex h-8 items-center rounded-[10px] px-3 text-xs font-medium text-[color:var(--theme-text-secondary)]">
            <span>zsh</span>
          </div>
        </div>

        <div className={`${frame.body} min-h-[11rem]`}>
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at top, color-mix(in srgb, var(--theme-text-primary) 10%, transparent), transparent 24%), linear-gradient(180deg, color-mix(in srgb, var(--theme-text-primary) 3%, transparent), transparent 26%)",
            }}
          />
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.055] mix-blend-soft-light"
            style={{
              backgroundImage:
                "radial-gradient(color-mix(in srgb, var(--theme-text-primary) 78%, transparent) 0.55px, transparent 0.55px)",
              backgroundSize: "8px 8px",
            }}
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[color:color-mix(in_srgb,var(--theme-text-primary)_10%,transparent)]" />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
            style={{ background: "linear-gradient(180deg, transparent, color-mix(in srgb, var(--theme-shadow-color) 16%, transparent))" }}
          />

          <div className="px-1.5 py-1.5" style={backgroundStyle}>
            <div className="font-mono text-[color:var(--theme-text-primary)]" style={getTerminalPreviewTextStyle(fontPreviewStyle, fontSize)}>
              <p style={{ color: accentColor }}>Last login: Sun Mar 8 11:21:07 2026</p>
              <p className="mt-2 text-[color:color-mix(in_srgb,var(--theme-text-primary)_92%,transparent)]">root@prod-node-01:~$ ssh root@prod-node-01</p>
              <p className="text-[color:var(--theme-text-secondary)]">Connecting to remote host...</p>
              <p className="mt-2 text-[color:color-mix(in_srgb,var(--theme-text-primary)_92%,transparent)]">root@prod-node-01:~$ tail -f /var/log/nginx/access.log</p>
              <p className="text-[color:var(--theme-text-secondary)]">200 GET /healthz 0.002</p>
              <p className="text-[color:var(--theme-text-secondary)]">200 GET /metrics 0.003</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
