"use client";

import { motion } from "framer-motion";
import {
  Check,
  Eye,
  Flame,
  GalleryVerticalEnd,
  Layers3,
  Minus,
  Moon,
  Palette,
  Plus,
  RefreshCcw,
  Sparkles,
  Sun,
  Type,
  Zap,
  Skull,
} from "lucide-react";
import { useMemo, type CSSProperties } from "react";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import { ShellBackgroundPicker, type ShellBackgroundOption } from "@components/settings/shell-background-picker";
import { useConfigStore } from "@stores/config/use-config-store";
import {
  DEFAULT_CONFIG,
  type AccentTonePreset,
  type AnimationPreset,
  getThemeMatchedShellBackground,
  type HoverEffectPreset,
  type ShadowDepthPreset,
  type ThemePreset,
} from "@models/config";
import {
  CYBER_BLACK_THEME_COLORS,
  DARK_THEME_COLORS,
  HIGH_CONTRAST_THEME_COLORS,
  LIGHT_THEME_COLORS,
  TECH_BLUE_THEME_COLORS,
  WARM_LIGHT_THEME_COLORS,
  type ThemeColors,
} from "@models/theme/schema";
import { cn } from "@utils/cn";

type ThemeOption = {
  value: ThemePreset;
  label: string;
  icon: typeof Sun;
  surfaceStyle: CSSProperties;
};

type OptionItem<T extends string> = {
  value: T;
  label: string;
  icon?: typeof Sparkles;
  color?: string;
};

type FontFamilyOption = {
  value: "system" | "mono" | "serif" | "rounded";
  label: string;
};

function createThemeSurfaceStyle(colors: ThemeColors): CSSProperties {
  return {
    backgroundImage: `linear-gradient(135deg, ${colors.bgPrimary} 0%, ${colors.bgSecondary} 52%, ${colors.accentPrimary} 100%)`,
  };
}

function DenseChoice({
  active,
  label,
  onClick,
  icon: Icon,
  color,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  icon?: typeof Sparkles;
  color?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "app-interactive-surface flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all duration-200",
        active
          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_32%,var(--theme-border-primary)_68%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-secondary)_90%)] shadow-[0_0_0_1px_color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)]"
          : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
      )}
    >
      {Icon ? (
        <div
          className="flex h-6 w-6 items-center justify-center rounded-lg text-[color:var(--theme-bg-primary)]"
          style={color ? { backgroundColor: color } : undefined}
        >
          <Icon className="h-3 w-3" />
        </div>
      ) : color ? (
        <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
      ) : null}
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[color:var(--theme-text-primary)]">
        {label}
      </span>
      {active ? <Check className="h-3.5 w-3.5 text-[color:var(--theme-accent-primary)]" strokeWidth={2.5} /> : null}
    </button>
  );
}

function CompactToggle({
  label,
  value,
  onToggle,
}: {
  label: string;
  value: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="app-interactive-surface flex w-full items-center justify-between rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2.5 py-2 text-left hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
    >
      <span className="text-[13px] font-medium text-[color:var(--theme-text-primary)]">{label}</span>
      <span
        className={cn(
          "rounded-full border px-2 py-0.5 text-[11px]",
          value
            ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_45%,transparent)] bg-[color:var(--theme-accent-primary)] text-[color:var(--theme-bg-primary)]"
            : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_76%,transparent)] text-[color:var(--theme-text-secondary)]"
        )}
      >
        {value ? "On" : "Off"}
      </span>
    </button>
  );
}

function CompactSection({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon?: typeof Sparkles;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        <span>{title}</span>
      </div>
      {children}
    </section>
  );
}

export function ThemeSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const { t } = useI18n();

  const themeOptions = useMemo<ThemeOption[]>(
    () => [
      { value: "light", label: t("themeSettings.light"), icon: Sun, surfaceStyle: createThemeSurfaceStyle(LIGHT_THEME_COLORS) },
      { value: "dark", label: t("themeSettings.dark"), icon: Moon, surfaceStyle: createThemeSurfaceStyle(DARK_THEME_COLORS) },
      { value: "tech-blue", label: t("themeSettings.tech"), icon: Zap, surfaceStyle: createThemeSurfaceStyle(TECH_BLUE_THEME_COLORS) },
      { value: "high-contrast", label: t("themeSettings.contrast"), icon: Eye, surfaceStyle: createThemeSurfaceStyle(HIGH_CONTRAST_THEME_COLORS) },
      { value: "warm-light", label: t("themeSettings.warm"), icon: Flame, surfaceStyle: createThemeSurfaceStyle(WARM_LIGHT_THEME_COLORS) },
      { value: "cyber-black", label: t("themeSettings.cyber"), icon: Skull, surfaceStyle: createThemeSurfaceStyle(CYBER_BLACK_THEME_COLORS) },
    ],
    [t],
  );

  const accentToneOptions = useMemo<OptionItem<AccentTonePreset>[]>(
    () => [
      { value: "theme", label: t("themeSettings.followTheme"), color: "var(--theme-text-disabled)" },
      { value: "blue", label: t("themeSettings.blue"), color: "var(--theme-accent-primary)" },
      { value: "violet", label: t("themeSettings.violet"), color: "var(--theme-accent-secondary)" },
      { value: "emerald", label: t("themeSettings.emerald"), color: "var(--theme-success)" },
      { value: "amber", label: t("themeSettings.amber"), color: "var(--theme-warning)" },
      { value: "rose", label: t("themeSettings.rose"), color: "var(--theme-error)" },
    ],
    [t],
  );

  const hoverEffectOptions = useMemo<OptionItem<HoverEffectPreset>[]>(
    () => [
      { value: "none", label: t("themeSettings.none") },
      { value: "lift", label: t("themeSettings.lift") },
      { value: "glow", label: t("themeSettings.glow") },
      { value: "tilt", label: t("themeSettings.tilt") },
    ],
    [t],
  );

  const motionOptions = useMemo<OptionItem<AnimationPreset>[]>(
    () => [
      { value: "none", label: t("themeSettings.still") },
      { value: "gentle", label: t("themeSettings.gentle") },
      { value: "balanced", label: t("themeSettings.balanced") },
      { value: "vivid", label: t("themeSettings.vivid") },
      { value: "bouncy", label: t("themeSettings.bouncy") },
      { value: "elastic", label: t("themeSettings.elastic") },
    ],
    [t],
  );

  const fontFamilyOptions = useMemo<FontFamilyOption[]>(
    () => [
      { value: "system", label: t("themeSettings.systemShort") },
      { value: "mono", label: t("themeSettings.monoShort") },
      { value: "serif", label: t("themeSettings.serifShort") },
      { value: "rounded", label: t("themeSettings.roundedShort") },
    ],
    [t],
  );

  const shadowDepthOptions = useMemo<OptionItem<ShadowDepthPreset>[]>(
    () => [
      { value: "soft", label: t("themeSettings.gentle") },
      { value: "balanced", label: t("themeSettings.balanced") },
      { value: "strong", label: t("themeSettings.strong") },
    ],
    [t],
  );

  const shellBackgroundOptions = useMemo<ShellBackgroundOption[]>(
    () => [
      {
        value: "scene-light-atlas",
        label: t("themeSettings.sequoia"),
        desc: t("themeSettings.coordinateWallpaper"),
        preview:
          "radial-gradient(48rem circle at 18% 16%, rgba(147, 197, 253, 0.34), transparent 58%), radial-gradient(42rem circle at 86% 12%, rgba(103, 232, 249, 0.26), transparent 58%), linear-gradient(160deg, #edf3ff 0%, #dbe7ff 46%, #c7d8f2 100%)",
      },
      {
        value: "scene-dark-nocturne",
        label: t("themeSettings.sonoma"),
        desc: t("themeSettings.coordinateWallpaper"),
        preview:
          "radial-gradient(46rem circle at 18% 14%, rgba(71, 85, 105, 0.18), transparent 58%), radial-gradient(40rem circle at 84% 14%, rgba(88, 28, 135, 0.12), transparent 58%), linear-gradient(160deg, #070910 0%, #11131a 42%, #1a1821 100%)",
      },
      {
        value: "scene-tech-blue-signal",
        label: t("themeSettings.monterey"),
        desc: t("themeSettings.coordinateWallpaper"),
        preview:
          "radial-gradient(52rem circle at 16% 18%, rgba(14, 165, 233, 0.32), transparent 56%), radial-gradient(44rem circle at 84% 16%, rgba(99, 102, 241, 0.24), transparent 58%), linear-gradient(156deg, #03111f 0%, #0b2239 44%, #102d4e 100%)",
      },
      {
        value: "scene-high-contrast-beacon",
        label: t("themeSettings.contrast"),
        desc: t("themeSettings.coordinateWallpaper"),
        preview:
          "radial-gradient(48rem circle at 18% 18%, rgba(255, 255, 255, 0.14), transparent 56%), radial-gradient(38rem circle at 84% 16%, rgba(251, 191, 36, 0.18), transparent 54%), linear-gradient(160deg, #050505 0%, #111111 46%, #1b1b1b 100%)",
      },
      {
        value: "scene-warm-light-ember",
        label: t("themeSettings.warm"),
        desc: t("themeSettings.coordinateWallpaper"),
        preview:
          "radial-gradient(46rem circle at 16% 20%, rgba(251, 146, 60, 0.36), transparent 58%), radial-gradient(40rem circle at 84% 14%, rgba(244, 114, 182, 0.22), transparent 62%), linear-gradient(154deg, #fff1df 0%, #ffd7ba 44%, #f2c6a3 100%)",
      },
      {
        value: "scene-cyber-black-grid",
        label: t("themeSettings.cyber"),
        desc: t("themeSettings.coordinateWallpaper"),
        preview:
          "radial-gradient(44rem circle at 18% 16%, rgba(0, 255, 159, 0.18), transparent 56%), radial-gradient(38rem circle at 84% 14%, rgba(255, 0, 255, 0.14), transparent 58%), linear-gradient(160deg, #000000 0%, #070707 42%, #101010 100%)",
      },
    ],
    [t],
  );

  const activeTheme = themeOptions.find((item) => item.value === config.theme) ?? themeOptions[0];
  const selectedMotionValue: AnimationPreset = config.motionEnabled ? config.animationPreset : "none";
  const activeMotion = motionOptions.find((item) => item.value === selectedMotionValue) ?? motionOptions[0];
  const activeScenePreset =
    config.shellBackgroundPreset === "custom" && !config.shellBackgroundImage
      ? getThemeMatchedShellBackground(config.theme)
      : config.shellBackgroundPreset;
  const activeSceneLabel = useMemo(() => {
    if (activeScenePreset === "custom") {
      return t("shellBackground.customImage");
    }
    if (activeScenePreset === "scene-light-atlas") {
      return t("themeSettings.sequoia");
    }
    if (activeScenePreset === "scene-dark-nocturne") {
      return t("themeSettings.sonoma");
    }
    if (activeScenePreset === "scene-tech-blue-signal") {
      return t("themeSettings.monterey");
    }
    if (activeScenePreset === "scene-high-contrast-beacon") {
      return t("themeSettings.contrast");
    }
    if (activeScenePreset === "scene-warm-light-ember") {
      return t("themeSettings.warm");
    }
    return t("themeSettings.cyber");
  }, [activeScenePreset, t]);

  const resetThemeSettings = () => {
    updateConfig({
      theme: DEFAULT_CONFIG.theme,
      fontFamily: DEFAULT_CONFIG.fontFamily,
      fontSize: DEFAULT_CONFIG.fontSize,
      motionEnabled: DEFAULT_CONFIG.motionEnabled,
      animationPreset: DEFAULT_CONFIG.animationPreset,
      hoverEffectPreset: DEFAULT_CONFIG.hoverEffectPreset,
      shellBackgroundPreset: getThemeMatchedShellBackground(DEFAULT_CONFIG.theme),
      shellBackgroundImage: DEFAULT_CONFIG.shellBackgroundImage,
      accentTonePreset: DEFAULT_CONFIG.accentTonePreset,
      surfaceOpacity: DEFAULT_CONFIG.surfaceOpacity,
      shadowDepthPreset: DEFAULT_CONFIG.shadowDepthPreset,
    });
  };

  return (
    <div className="grid gap-3 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1.28fr)_288px]">
      <div className="min-w-0 space-y-3 xl:min-h-0 xl:overflow-x-hidden xl:overflow-y-auto xl:pr-1">
        <motion.div
          key={`${config.theme}-${config.fontSize}-${config.accentTonePreset}-${activeScenePreset}-${selectedMotionValue}-${config.surfaceOpacity}-${config.shadowDepthPreset}-${config.shellBackgroundImage ? "custom-image" : "no-custom-image"}`}
          initial={{ opacity: 0.94, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="app-interactive-surface app-surface-card relative flex min-h-[220px] overflow-hidden rounded-[18px] p-3.5 text-[color:var(--theme-text-primary)]"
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
                onClick={resetThemeSettings}
                className="h-7 rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2.5 text-[color:var(--theme-text-secondary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)] hover:text-[color:var(--theme-text-primary)]"
              >
                <RefreshCcw className="mr-1 h-3.5 w-3.5" />
                {t("terminalPanel.reset")}
              </Button>
            </div>

            <div className="mt-auto grid gap-3 lg:grid-cols-[minmax(0,1fr)_168px] lg:items-end">
              <div className="self-end">
                <div className="text-[20px] font-semibold tracking-tight">{activeTheme.label}</div>
                <div className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
                  {config.fontFamily} · {config.fontSize}px · {activeSceneLabel}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[activeTheme.label, activeSceneLabel, activeMotion.label, `${config.surfaceOpacity}%`].map((item, index) => (
                    <span
                      key={`${item}-${index}`}
                      className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2.5 py-1 text-[11px] text-[color:var(--theme-text-secondary)] backdrop-blur-xl"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2 backdrop-blur-xl">
                <div className="space-y-1.5">
                  <div className="h-6 rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_72%,transparent)]" />
                  <div className="h-12 rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)]" />
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="h-10 rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)]" />
                    <div className="h-10 rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)]" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        <div className="grid gap-3 xl:grid-cols-[0.86fr_0.86fr_1.28fr] xl:items-start">
          <CompactSection title={t("themeSettings.themeShort")} icon={Type}>
            <div className="space-y-2">
              {themeOptions.map((theme) => {
                const Icon = theme.icon;
                return (
                  <button
                    key={theme.value}
                    type="button"
                    onClick={() => updateConfig({ theme: theme.value })}
                    className={cn(
                      "app-interactive-surface flex items-center gap-2.5 rounded-xl border px-2.5 py-2",
                      config.theme === theme.value
                        ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_32%,var(--theme-border-primary)_68%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-secondary)_90%)]"
                        : "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
                    )}
                  >
                    <div className="h-7 w-7 rounded-lg" style={theme.surfaceStyle} />
                    <div className="min-w-0 flex-1 flex items-center gap-2 text-[13px] font-medium text-[color:var(--theme-text-primary)]">
                      <Icon className="h-3.5 w-3.5 text-[color:var(--theme-text-secondary)]" />
                      <span className="truncate">{theme.label}</span>
                    </div>
                    {config.theme === theme.value ? <Check className="h-3.5 w-3.5 text-[color:var(--theme-accent-primary)]" strokeWidth={2.5} /> : null}
                  </button>
                );
              })}
            </div>
          </CompactSection>

          <CompactSection title={t("themeSettings.accent")} icon={Palette}>
            <div className="space-y-2">
              {accentToneOptions.map((item) => (
                <DenseChoice
                  key={item.value}
                  active={config.accentTonePreset === item.value}
                  label={item.label}
                  color={item.color}
                  onClick={() => updateConfig({ accentTonePreset: item.value })}
                />
              ))}
            </div>
          </CompactSection>

          <CompactSection title={t("themeSettings.motionShort")} icon={Sparkles}>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3">
              {motionOptions.map((item) => (
                <DenseChoice
                  key={item.value}
                  active={selectedMotionValue === item.value}
                  label={item.label}
                  onClick={() =>
                    updateConfig({
                      motionEnabled: item.value !== "none",
                      animationPreset: item.value === "none" ? config.animationPreset : item.value,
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
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
              <GalleryVerticalEnd className="h-3.5 w-3.5" />
              <span>{t("themeSettings.scene")}</span>
            </div>
            <div className="space-y-2">
              <div className="app-surface-dense rounded-xl px-3 py-3">
                <div className="text-[13px] font-medium text-[color:var(--theme-text-primary)]">{activeSceneLabel}</div>
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                  {t("themeSettings.coordinateWallpaper")}
                </div>
              </div>
              <ShellBackgroundPicker
                options={shellBackgroundOptions}
                preset={config.shellBackgroundPreset}
                image={config.shellBackgroundImage}
                onPresetChange={(value) => updateConfig({ shellBackgroundPreset: value })}
                onImageChange={(value) => updateConfig({ shellBackgroundImage: value })}
              />
              <div className="app-surface-dense rounded-xl px-3 py-2.5">
                <div className="flex items-center justify-between text-[13px] text-[color:var(--theme-text-primary)]">
                  <span>{t("theme.animation")}</span>
                  <span>{activeMotion.label}</span>
                </div>
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                  {t("themeSettings.shapeFeedback")}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2.5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t("themeSettings.interactionPanel")}</span>
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {hoverEffectOptions.map((item) => (
                  <DenseChoice
                    key={item.value}
                    active={config.hoverEffectPreset === item.value}
                    label={item.label}
                    onClick={() => updateConfig({ hoverEffectPreset: item.value })}
                  />
                ))}
              </div>
              <CompactToggle
                label={t("themeSettings.aiAssistant")}
                value={config.aiAssistantEnabled}
                onToggle={() => updateConfig({ aiAssistantEnabled: !config.aiAssistantEnabled })}
              />
            </div>
          </div>

          <div className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2.5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
              <Layers3 className="h-3.5 w-3.5" />
              <span>{t("themeSettings.surface")}</span>
            </div>
            <div className="space-y-3">
              <div>
                <div className="mb-1.5 text-[12px] text-[color:var(--theme-text-primary)]">{t("themeSettings.fontShort")}</div>
                <div className="grid grid-cols-2 gap-2">
                  {fontFamilyOptions.map((item) => (
                    <DenseChoice
                      key={item.value}
                      active={config.fontFamily === item.value}
                      label={item.label}
                      onClick={() => updateConfig({ fontFamily: item.value })}
                    />
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[12px] text-[color:var(--theme-text-primary)]">
                  <span>{t("theme.fontSize")}</span>
                  <span>{config.fontSize}px</span>
                </div>
                <div className="mb-2 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => updateConfig({ fontSize: Math.max(DEFAULT_CONFIG.fontSize - 4, config.fontSize - 1) })}
                    className="app-interactive-surface flex h-7 w-7 items-center justify-center rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_76%,transparent)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateConfig({ fontSize: Math.min(24, config.fontSize + 1) })}
                    className="app-interactive-surface flex h-7 w-7 items-center justify-center rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_76%,transparent)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  type="range"
                  min={12}
                  max={24}
                  value={config.fontSize}
                  onChange={(event) => updateConfig({ fontSize: Number(event.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] accent-[color:var(--theme-accent-primary)]"
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[12px] text-[color:var(--theme-text-primary)]">
                  <span>{t("themeSettings.opacity")}</span>
                  <span>{config.surfaceOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={96}
                  value={config.surfaceOpacity}
                  onChange={(event) => updateConfig({ surfaceOpacity: Number(event.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] accent-[color:var(--theme-accent-primary)]"
                />
              </div>
              <div>
                <div className="mb-1.5 text-[12px] text-[color:var(--theme-text-primary)]">{t("themeSettings.depth")}</div>
                <div className="grid grid-cols-3 gap-2">
                  {shadowDepthOptions.map((item) => (
                    <DenseChoice
                      key={item.value}
                      active={config.shadowDepthPreset === item.value}
                      label={item.label}
                      onClick={() => updateConfig({ shadowDepthPreset: item.value })}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
