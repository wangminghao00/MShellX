import type { AppConfig } from "@models/config/schema";

export const selectConfig = (state: { config: AppConfig }) => state.config;
export const selectTheme = (state: { config: AppConfig }) => state.config.theme;
export const selectLanguage = (state: { config: AppConfig }) => state.config.language;
