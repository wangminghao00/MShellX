"use client";

import type { CSSProperties } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { DEFAULT_CONFIG, type AppConfig } from "@models/config";
import {
  getTerminalChromePalette,
  getTerminalFrameClasses,
  getTerminalFrameStyles,
  getTerminalPreviewTextStyle,
} from "./terminal-appearance";
import { useTerminalBackgroundImageUrl } from "./use-terminal-background-image-url";
import type { TerminalTheme } from "@models/theme/terminal-theme";

interface TerminalPreviewProps {
  config: AppConfig;
  fontPreviewStyle: CSSProperties;
  themePalette: TerminalTheme;
}

export function TerminalPreview({
  config,
  fontPreviewStyle,
  themePalette,
}: TerminalPreviewProps) {
  const { t } = useI18n();
  const frame = getTerminalFrameClasses(config.lowPerfMode);
  const chromePalette = getTerminalChromePalette(config);
  const customBackgroundUrl = useTerminalBackgroundImageUrl({
    mode: config.terminalBackgroundMode,
    imagePath: config.terminalBackgroundImagePath,
  });
  const frameStyle = getTerminalFrameStyles(config, customBackgroundUrl);

  return (
    <div className="rounded-[18px] bg-transparent p-0">
      <div
        className="relative overflow-hidden rounded-[18px] border shadow-[0_20px_40px_rgba(3,8,16,0.42)]"
        style={{
          borderColor: chromePalette.shellBorder,
          backgroundColor: chromePalette.shellBackground,
        }}
      >
        <div className="relative flex min-h-11 items-center gap-1.5 bg-transparent px-0 py-1">
          <div
            className="pointer-events-none absolute inset-y-0 left-24 right-24 top-0 rounded-t-[18px] opacity-50"
            style={{ background: frameStyle.overlayRadial }}
          />
          <div
            className="flex h-8 items-center rounded-[10px] border px-3 text-xs font-medium"
            style={{
              borderColor: chromePalette.shellBorder,
              backgroundColor: "rgba(15, 23, 38, 0.52)",
              color: chromePalette.shellText,
            }}
          >
            <span>{t("terminalSettings.previewShell")}</span>
          </div>
        </div>

        <div className={`${frame.body} min-h-[11rem]`} style={frameStyle.body}>
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: frameStyle.overlayRadial }}
          />
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.055] mix-blend-soft-light"
            style={{
              backgroundImage: frameStyle.overlayNoise,
              backgroundSize: "8px 8px",
            }}
          />
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px"
            style={{ background: frameStyle.topLine }}
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
            style={{ background: frameStyle.bottomShade }}
          />

          <div className="px-1.5 py-1.5">
            <div
              className="font-mono"
              style={{
                ...getTerminalPreviewTextStyle(fontPreviewStyle, DEFAULT_CONFIG.terminalFontSize),
                color: themePalette.foreground,
              }}
            >
              <p style={{ color: themePalette.foreground }}>
                {t("terminalSettings.previewSshCommand")}
              </p>
              <p style={{ color: themePalette.foreground, opacity: 0.62 }}>
                {t("terminalSettings.previewLastLogin")}
              </p>
              <p className="mt-2" style={{ color: themePalette.foreground }}>
                {t("terminalSettings.previewTailCommand")}
              </p>
              <p style={{ color: themePalette.foreground, opacity: 0.62 }}>
                {t("terminalSettings.previewConnecting")}
              </p>
              <p className="mt-2" style={{ color: themePalette.foreground }}>
                {t("terminalSettings.previewAccessLineOne")}
              </p>
              <p style={{ color: themePalette.foreground, opacity: 0.62 }}>
                {t("terminalSettings.previewAccessLineTwo")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
