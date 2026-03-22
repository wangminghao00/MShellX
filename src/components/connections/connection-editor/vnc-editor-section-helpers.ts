import type {
  VncAdvancedOptionValue,
} from "@models/connections/connection-types";
import { resolveVncOptionValue } from "@models/connections/vnc-expert-catalog";
import type { SectionId } from "./shared";

export const ENCRYPTION_POLICY_OPTIONS = [
  { value: "serverChoice", en: "Let VNC server choose", zh: "让 VNC 服务端决定" },
  { value: "alwaysMaximum", en: "Always maximum", zh: "始终最高加密" },
  { value: "alwaysOn", en: "Always on", zh: "始终启用加密" },
  { value: "preferOn", en: "Prefer on", zh: "优先启用加密" },
  { value: "preferOff", en: "Prefer off", zh: "优先关闭加密" },
] as const;

export const AUTH_MODE_OPTIONS = [
  { value: "auto", en: "Auto", zh: "自动" },
  { value: "vncPassword", en: "Password", zh: "仅密码" },
  { value: "userPass", en: "Username + Password", zh: "用户名 + 密码" },
  { value: "none", en: "No authentication", zh: "无需认证" },
  { value: "sso", en: "Single sign-on", zh: "单点登录" },
  { value: "smartcard", en: "Smartcard / certificate", zh: "智能卡 / 证书" },
] as const;

export function parseVncLabels(value: string): string[] {
  return value
    .split(",")
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
}

export function formatVncValue(value: VncAdvancedOptionValue): string {
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  return String(value);
}

export function resolveVncEditorTab(activeSection: SectionId) {
  return activeSection === "vncOptions"
    ? "options"
    : activeSection === "vncExpert"
      ? "expert"
      : "general";
}

export function resolveVncAuthVisibility(authMode: string) {
  return {
    showUsername: authMode === "auto" || authMode === "userPass",
    showPassword:
      authMode === "auto" ||
      authMode === "vncPassword" ||
      authMode === "userPass",
    showAuthPlaceholder: authMode === "sso" || authMode === "smartcard",
  };
}

export function getVncAuthPlaceholderText(
  authMode: string,
  isEnglish: boolean,
) {
  if (authMode === "sso") {
    return isEnglish
      ? "SSO is not implemented yet. Connection will fail with an explicit unsupported error."
      : "SSO 当前未实现，连接时会返回明确的未实现错误。";
  }
  return isEnglish
    ? "Smartcard/certificate auth is not implemented yet. Connection will fail with an explicit unsupported error."
    : "智能卡/证书认证当前未实现，连接时会返回明确的未实现错误。";
}

export function resolveSelectedVncEffectiveValue(args: {
  parameterKey: string;
  selectedOption?: { value: VncAdvancedOptionValue; useAppPreference: boolean };
  selectedMappedFieldValue?: unknown;
  vncAppPreferences: Record<string, string | number | boolean>;
}) {
  const { parameterKey, selectedOption, selectedMappedFieldValue, vncAppPreferences } = args;
  return selectedOption
    ? resolveVncOptionValue(parameterKey, selectedOption, vncAppPreferences)
    : selectedMappedFieldValue !== undefined &&
        (typeof selectedMappedFieldValue === "string" ||
          typeof selectedMappedFieldValue === "number" ||
          typeof selectedMappedFieldValue === "boolean")
      ? selectedMappedFieldValue
      : resolveVncOptionValue(parameterKey, undefined, vncAppPreferences);
}
