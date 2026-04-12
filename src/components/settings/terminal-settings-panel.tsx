"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Minus, Plus, RefreshCcw } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { TerminalPreview } from "@components/terminal/terminal-preview";
import { toast } from "@components/ui/notify";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { saveTerminalBackgroundImage } from "@stores/config/config-storage";
import {
  DEFAULT_CONFIG,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  TERMINAL_BACKGROUND_PRESETS,
  type AppConfig,
} from "@models/config";
import { resolveTerminalTheme } from "@models/theme/terminal-theme";
import { getTerminalBackgroundPresetVisual } from "@components/terminal/terminal-appearance";
import { TERMINAL_BACKGROUND_IMAGE_UPDATED_EVENT } from "@components/terminal/use-terminal-background-image-url";
import {
  SettingsChoice,
  SettingsGroup,
  SettingsSlider,
  SettingsToggle,
} from "./settings-primitives";

type FontOption = {
  value: AppConfig["terminalFontFamily"];
  label: string;
  accent: string;
};

type BackgroundPresetOption = {
  value: AppConfig["terminalBackgroundPreset"];
  label: string;
  accent: string;
};

function CompactSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
        {title}
      </div>
      {children}
    </section>
  );
}

const MAX_UPLOAD_IMAGE_SIZE = 12 * 1024 * 1024;
const MAX_BACKGROUND_EDGE = 2048;

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Read file failed"));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Read file failed"));
        return;
      }
      resolve(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Load image failed"));
    image.src = source;
  });
}

async function toPngDataUrl(file: File) {
  const dataUrl = await readFileAsDataUrl(file);
  const image = await loadImage(dataUrl);
  const scale = Math.min(
    1,
    MAX_BACKGROUND_EDGE / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Create image context failed");
  }
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/png");
}

function isHexColor(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function TerminalSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const { t } = useI18n();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [foregroundDraft, setForegroundDraft] = useState(config.terminalForegroundColor);

  useEffect(() => {
    setForegroundDraft(config.terminalForegroundColor);
  }, [config.terminalForegroundColor]);

  const fontOptions = useMemo<FontOption[]>(
    () => [
      {
        value: "system",
        label: t("terminalSettings.wpsSans"),
        accent: "var(--theme-accent-secondary)",
      },
      {
        value: "mono",
        label: t("terminalSettings.wpsMono"),
        accent: "var(--theme-info)",
      },
      {
        value: "serif",
        label: t("terminalSettings.wpsSerif"),
        accent: "var(--theme-warning)",
      },
    ],
    [t],
  );

  const backgroundOptions = useMemo<BackgroundPresetOption[]>(
    () =>
      TERMINAL_BACKGROUND_PRESETS.map((preset) => ({
        value: preset,
        label: t(`terminalSettings.${preset}`),
        accent: getTerminalBackgroundPresetVisual(preset).accent,
      })),
    [t],
  );

  const previewPalette = useMemo(() => resolveTerminalTheme(config), [config]);
  const activeFont =
    fontOptions.find((item) => item.value === config.terminalFontFamily) ??
    fontOptions[0];
  const activeBackground =
    backgroundOptions.find((item) => item.value === config.terminalBackgroundPreset) ??
    backgroundOptions[0];
  const fontPreviewStyle = {
    fontFamily:
      config.terminalFontFamily === "mono"
        ? '"Cascadia Mono", "JetBrains Mono", "Consolas", "Noto Sans Mono CJK SC", monospace'
        : config.terminalFontFamily === "serif"
          ? '"SimSun", "Songti SC", "Noto Serif CJK SC", serif'
          : '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Segoe UI", sans-serif',
  } as const;

  const resetTerminal = () => {
    updateConfig({
      terminalFontFamily: DEFAULT_CONFIG.terminalFontFamily,
      terminalFontSize: DEFAULT_CONFIG.terminalFontSize,
      terminalMouseWheelSpeed: DEFAULT_CONFIG.terminalMouseWheelSpeed,
      terminalCopyOnSelect: DEFAULT_CONFIG.terminalCopyOnSelect,
      terminalRightClickPaste: DEFAULT_CONFIG.terminalRightClickPaste,
      terminalForegroundColor: DEFAULT_CONFIG.terminalForegroundColor,
      terminalBackgroundMode: DEFAULT_CONFIG.terminalBackgroundMode,
      terminalBackgroundPreset: DEFAULT_CONFIG.terminalBackgroundPreset,
      terminalBackgroundImagePath: DEFAULT_CONFIG.terminalBackgroundImagePath,
    });
  };

  const applyForegroundColor = (value: string) => {
    const normalized = value.trim().toLowerCase();
    if (!isHexColor(normalized)) {
      toast.error(t("terminalSettings.invalidForegroundColor"));
      setForegroundDraft(config.terminalForegroundColor);
      return;
    }
    updateConfig({ terminalForegroundColor: normalized });
    setForegroundDraft(normalized);
  };

  const handleBackgroundUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = "";
    if (!file) {
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error(t("terminalSettings.selectImage"));
      return;
    }
    if (file.size > MAX_UPLOAD_IMAGE_SIZE) {
      toast.error(t("terminalSettings.imageTooLarge"));
      return;
    }

    try {
      const dataUrl = await toPngDataUrl(file);
      const savedPath = await saveTerminalBackgroundImage(dataUrl);
      if (!savedPath) {
        throw new Error("Save background image failed");
      }
      updateConfig({
        terminalBackgroundMode: "custom-image",
        terminalBackgroundImagePath: savedPath,
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(TERMINAL_BACKGROUND_IMAGE_UPDATED_EVENT));
      }
      toast.success(t("terminalSettings.uploadSuccess"));
    } catch {
      toast.error(t("terminalSettings.importFailed"));
    }
  };

  const uploadedBackgroundReady = Boolean(config.terminalBackgroundImagePath);
  const backgroundSummaryValue =
    config.terminalBackgroundMode === "custom-image" && uploadedBackgroundReady
      ? t("terminalSettings.uploadedBackground")
      : activeBackground.label;

  return (
    <div className="grid gap-3 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1.28fr)_288px]">
      <div className="min-w-0 space-y-3 xl:min-h-0 xl:overflow-x-hidden xl:overflow-y-auto xl:pr-1">
        <div
          key={`${config.terminalFontFamily}-${config.terminalFontSize}-${config.terminalForegroundColor}-${config.terminalBackgroundMode}-${config.terminalBackgroundPreset}-${config.terminalBackgroundImagePath ?? "none"}-${config.terminalMouseWheelSpeed}`}
          className="app-interactive-surface app-surface-card relative flex min-h-[220px] overflow-hidden rounded-[18px] p-3.5 text-[color:var(--theme-text-primary)] transition-[opacity,transform] duration-150"
          style={{
            backgroundColor: "var(--background)",
            backgroundImage: "var(--app-shell-bg-image)",
            backgroundSize: "cover",
            backgroundPosition: "center center",
          }}
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-80"
            aria-hidden="true"
            style={{
              background:
                "radial-gradient(48% 54% at 16% 22%, color-mix(in srgb, var(--theme-accent-primary) 22%, transparent), transparent 72%), radial-gradient(42% 48% at 84% 18%, color-mix(in srgb, var(--theme-accent-secondary) 16%, transparent), transparent 74%), radial-gradient(38% 44% at 56% 82%, color-mix(in srgb, var(--theme-text-primary) 10%, transparent), transparent 78%)",
            }}
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,white_8%,transparent),transparent_20%,transparent_84%,color-mix(in_srgb,white_4%,transparent))]" />

          <div className="relative flex w-full flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[color:color-mix(in_srgb,var(--theme-text-primary)_75%,transparent)]" />
                <span className="h-2 w-2 rounded-full bg-[color:color-mix(in_srgb,var(--theme-text-primary)_45%,transparent)]" />
                <span className="h-2 w-2 rounded-full bg-[color:color-mix(in_srgb,var(--theme-text-primary)_20%,transparent)]" />
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={resetTerminal}
                className="h-7 rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2.5 text-[color:var(--theme-text-secondary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)] hover:text-[color:var(--theme-text-primary)]"
              >
                <RefreshCcw className="mr-1 h-3.5 w-3.5" />
                {t("terminalPanel.reset")}
              </Button>
            </div>

            <div className="mt-auto flex items-end gap-3">
              <div className="min-w-0 flex-1 self-end">
                <div className="text-[20px] font-semibold tracking-tight">{t("terminalPanel.terminal")}</div>
                <div className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
                  {activeFont.label} · {config.terminalFontSize}px · {backgroundSummaryValue}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[
                    activeFont.label,
                    `${config.terminalFontSize}px`,
                    config.terminalForegroundColor,
                    backgroundSummaryValue,
                    `${config.terminalMouseWheelSpeed}`,
                  ].map((item, index) => (
                    <span
                      key={`${item}-${index}`}
                      className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)] backdrop-blur-xl"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="w-[100px] min-w-[100px] max-w-[100px] flex-none overflow-hidden">
                <TerminalPreview
                  config={config}
                  fontPreviewStyle={fontPreviewStyle}
                  themePalette={previewPalette}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-3 xl:grid-cols-2 xl:items-start">
          <CompactSection title={t("terminalSettings.typography")}>
            <div className="space-y-2">
              {fontOptions.map((item) => (
                <SettingsChoice
                  key={item.value}
                  active={config.terminalFontFamily === item.value}
                  label={item.label}
                  onClick={() => updateConfig({ terminalFontFamily: item.value })}
                  accent={item.accent}
                />
              ))}
            </div>

            <div className="app-surface-dense rounded-xl px-3 py-2.5">
              <div className="mb-2 flex items-center justify-between text-[13px] text-[color:var(--theme-text-primary)]">
                <span>{t("terminalSettings.fontSize")}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig({
                        terminalFontSize: Math.max(MIN_FONT_SIZE, config.terminalFontSize - 1),
                      })
                    }
                    className="app-interactive-surface app-surface-dense flex h-7 w-7 items-center justify-center rounded-lg border-[color:var(--theme-border-primary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-10 text-center">{config.terminalFontSize}px</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig({
                        terminalFontSize: Math.min(MAX_FONT_SIZE, config.terminalFontSize + 1),
                      })
                    }
                    className="app-interactive-surface app-surface-dense flex h-7 w-7 items-center justify-center rounded-lg border-[color:var(--theme-border-primary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                value={config.terminalFontSize}
                onChange={(event) =>
                  updateConfig({ terminalFontSize: Number(event.target.value) })
                }
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] accent-[color:var(--theme-accent-primary)]"
              />
            </div>
          </CompactSection>

          <CompactSection title={t("terminalSettings.background")}>
            <div className="max-h-[24rem] space-y-2 overflow-auto pr-1">
              {backgroundOptions.map((item) => (
                <SettingsChoice
                  key={item.value}
                  active={
                    config.terminalBackgroundMode === "preset" &&
                    config.terminalBackgroundPreset === item.value
                  }
                  label={item.label}
                  accent={item.accent}
                  onClick={() =>
                    updateConfig({
                      terminalBackgroundMode: "preset",
                      terminalBackgroundPreset: item.value,
                    })
                  }
                />
              ))}
            </div>
          </CompactSection>
        </div>
      </div>

      <aside className="app-surface-card rounded-[18px] p-3 xl:min-h-0 xl:overflow-y-auto">
        <div className="space-y-3">
          <div className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2.5">
            <SettingsGroup title={t("terminalSettings.fontTone")}>
              <div className="app-surface-dense rounded-xl px-3 py-2.5">
                <div className="mb-2 flex items-center justify-between text-[13px] text-[color:var(--theme-text-primary)]">
                  <span>{t("terminalSettings.fontTone")}</span>
                  <span className="font-mono text-[12px] text-[color:var(--theme-text-secondary)]">
                    {config.terminalForegroundColor}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.terminalForegroundColor}
                    onChange={(event) => applyForegroundColor(event.target.value)}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-[color:var(--theme-border-primary)] bg-transparent p-1"
                  />
                  <Input
                    value={foregroundDraft}
                    onChange={(event) => setForegroundDraft(event.target.value)}
                    onBlur={() => applyForegroundColor(foregroundDraft)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        applyForegroundColor(foregroundDraft);
                      }
                    }}
                    placeholder="#d6e8ff"
                    className="h-9 text-[12px] font-mono"
                  />
                </div>
              </div>
            </SettingsGroup>
          </div>

          <div className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2.5">
            <SettingsGroup title={t("terminalPanel.behavior")}>
              <div className="space-y-2">
                <SettingsToggle
                  label={t("terminalSettings.copyOnSelect")}
                  value={config.terminalCopyOnSelect}
                  onToggle={() =>
                    updateConfig({ terminalCopyOnSelect: !config.terminalCopyOnSelect })
                  }
                />
                <SettingsToggle
                  label={t("terminalSettings.rightClickPaste")}
                  value={config.terminalRightClickPaste}
                  onToggle={() =>
                    updateConfig({ terminalRightClickPaste: !config.terminalRightClickPaste })
                  }
                />
              </div>
              <div className="mt-2">
                <SettingsSlider
                  label={t("terminalSettings.wheel")}
                  valueLabel={`${config.terminalMouseWheelSpeed}`}
                  min={1}
                  max={10}
                  value={config.terminalMouseWheelSpeed}
                  onChange={(value) => updateConfig({ terminalMouseWheelSpeed: value })}
                />
              </div>
            </SettingsGroup>
          </div>

          <div className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2.5">
            <SettingsGroup title={t("terminalSettings.backgroundUploadMode")}>
              <div className="space-y-2">
                <SettingsChoice
                  active={false}
                  label={t("terminalSettings.upload")}
                  description={
                    uploadedBackgroundReady ? t("terminalSettings.uploadedBackground") : undefined
                  }
                  onClick={() => uploadInputRef.current?.click()}
                  accent="var(--theme-accent-secondary)"
                />
                {uploadedBackgroundReady ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      className="h-8 text-xs"
                      onClick={() => updateConfig({ terminalBackgroundMode: "custom-image" })}
                    >
                      {t("terminalSettings.backgroundUploadMode")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-8 text-xs"
                      onClick={() => updateConfig({ terminalBackgroundMode: "preset" })}
                    >
                      {t("terminalSettings.backgroundPresetMode")}
                    </Button>
                  </div>
                ) : null}
              </div>
            </SettingsGroup>
          </div>
        </div>
      </aside>

      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleBackgroundUpload}
      />
    </div>
  );
}
