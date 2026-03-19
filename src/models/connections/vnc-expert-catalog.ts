import type {
  VncAdvancedOptionEntry,
  VncAdvancedOptions,
  VncAdvancedOptionValue,
} from "./connection-types";

export type VncAppPreferences = Record<string, VncAdvancedOptionValue>;
export type VncExpertValueType = "boolean" | "number" | "string" | "enum";

export type VncExpertCatalogItem = {
  key: string;
  label: string;
  description: string;
  valueType: VncExpertValueType;
  enumValues?: string[];
  defaultValue: VncAdvancedOptionValue;
  backendConsumed: boolean;
  mappedField?: string;
};

export const VNC_EXPERT_CATALOG_V1: VncExpertCatalogItem[] = [
  {
    key: "authMode",
    label: "Authentication mode",
    description: "Controls the VNC authentication negotiation strategy.",
    valueType: "enum",
    enumValues: ["auto", "vncPassword", "userPass", "none", "sso", "smartcard"],
    defaultValue: "auto",
    backendConsumed: true,
    mappedField: "vncAuthMode",
  },
  {
    key: "encryptionPolicy",
    label: "Encryption policy",
    description: "Selects how aggressively encryption should be negotiated.",
    valueType: "enum",
    enumValues: ["serverChoice", "alwaysMaximum", "alwaysOn", "preferOn", "preferOff"],
    defaultValue: "serverChoice",
    backendConsumed: true,
    mappedField: "vncEncryptionPolicy",
  },
  {
    key: "tlsServerName",
    label: "TLS server name",
    description: "Optional TLS SNI or certificate hostname override.",
    valueType: "string",
    defaultValue: "",
    backendConsumed: true,
    mappedField: "vncTlsServerName",
  },
  {
    key: "preferredEncoding",
    label: "Preferred encoding",
    description: "Preferred frame encoding sent by server.",
    valueType: "enum",
    enumValues: ["auto", "tight", "zrle", "hextile", "raw"],
    defaultValue: "auto",
    backendConsumed: true,
    mappedField: "vncPreferredEncoding",
  },
  {
    key: "pictureQuality",
    label: "Picture quality",
    description: "High-level picture quality preset for the viewer.",
    valueType: "enum",
    enumValues: ["auto", "lossless", "high", "balanced", "low"],
    defaultValue: "auto",
    backendConsumed: true,
    mappedField: "vncPictureQuality",
  },
  {
    key: "colorLevel",
    label: "Color level",
    description: "Color depth preference used by the VNC transport.",
    valueType: "enum",
    enumValues: ["full", "high", "medium", "low"],
    defaultValue: "full",
    backendConsumed: true,
    mappedField: "vncColorLevel",
  },
  {
    key: "compressionLevel",
    label: "Compression level",
    description: "Compression level hint from 0 (low) to 9 (high).",
    valueType: "number",
    defaultValue: 6,
    backendConsumed: true,
    mappedField: "vncCompressionLevel",
  },
  {
    key: "qualityLevel",
    label: "Quality level",
    description: "Quality level hint from 0 (low) to 9 (high).",
    valueType: "number",
    defaultValue: 6,
    backendConsumed: true,
    mappedField: "vncQualityLevel",
  },
  {
    key: "cursorMode",
    label: "Cursor mode",
    description: "Defines whether remote, local, or dot cursor is shown.",
    valueType: "enum",
    enumValues: ["remote", "local", "dot"],
    defaultValue: "remote",
    backendConsumed: true,
    mappedField: "vncCursorMode",
  },
  {
    key: "viewOnly",
    label: "View-only",
    description: "Disables pointer and keyboard input when enabled.",
    valueType: "boolean",
    defaultValue: false,
    backendConsumed: true,
    mappedField: "vncViewOnly",
  },
  {
    key: "clipboard",
    label: "Clipboard",
    description: "Enables clipboard synchronization with remote server.",
    valueType: "boolean",
    defaultValue: true,
    backendConsumed: true,
    mappedField: "vncMapClipboard",
  },
  {
    key: "keyPassthrough",
    label: "Key pass-through",
    description: "Passes special shortcut keys directly to the remote session.",
    valueType: "boolean",
    defaultValue: true,
    backendConsumed: true,
    mappedField: "vncKeyPassthrough",
  },
  {
    key: "scalingMode",
    label: "Scaling mode",
    description: "Viewer-side scaling strategy.",
    valueType: "enum",
    enumValues: ["fit", "fill", "actual", "custom"],
    defaultValue: "fit",
    backendConsumed: false,
    mappedField: "vncScalingMode",
  },
  {
    key: "preserveAspectRatio",
    label: "Preserve aspect ratio",
    description: "Preserves remote aspect ratio when scaling is enabled.",
    valueType: "boolean",
    defaultValue: true,
    backendConsumed: false,
    mappedField: "vncPreserveAspectRatio",
  },
  {
    key: "sharedSession",
    label: "Shared session",
    description: "Allows sharing the same desktop with another viewer.",
    valueType: "boolean",
    defaultValue: true,
    backendConsumed: true,
    mappedField: "vncSharedSession",
  },
  {
    key: "fullscreen",
    label: "Open in fullscreen",
    description: "Starts standalone VNC window in fullscreen mode.",
    valueType: "boolean",
    defaultValue: false,
    backendConsumed: false,
    mappedField: "vncFullscreen",
  },
  {
    key: "showToolbar",
    label: "Show toolbar",
    description: "Controls whether standalone window toolbar is shown by default.",
    valueType: "boolean",
    defaultValue: true,
    backendConsumed: false,
  },
  {
    key: "copyOnSelect",
    label: "Copy on select",
    description: "Copies selected remote text to local clipboard automatically.",
    valueType: "boolean",
    defaultValue: false,
    backendConsumed: false,
  },
  {
    key: "pointerSmoothing",
    label: "Pointer smoothing",
    description: "Applies client-side pointer smoothing for high-latency links.",
    valueType: "boolean",
    defaultValue: true,
    backendConsumed: false,
  },
];

export const VNC_EXPERT_CATALOG_MAP = new Map(
  VNC_EXPERT_CATALOG_V1.map((item) => [item.key, item]),
);

export function getVncExpertCatalogItem(key: string): VncExpertCatalogItem | undefined {
  return VNC_EXPERT_CATALOG_MAP.get(key);
}

export function coerceVncCatalogValue(
  catalog: VncExpertCatalogItem,
  rawValue: unknown,
): VncAdvancedOptionValue {
  if (catalog.valueType === "boolean") {
    return Boolean(rawValue);
  }

  if (catalog.valueType === "number") {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) {
      return Number(catalog.defaultValue) || 0;
    }
    return parsed;
  }

  if (catalog.valueType === "enum") {
    const candidate = String(rawValue ?? "").trim();
    if (catalog.enumValues?.includes(candidate)) {
      return candidate;
    }
    return String(catalog.defaultValue);
  }

  return String(rawValue ?? "");
}

export function resolveVncOptionValue(
  key: string,
  option: VncAdvancedOptionEntry | undefined,
  appPreferences: VncAppPreferences,
): VncAdvancedOptionValue {
  const catalog = getVncExpertCatalogItem(key);
  if (!catalog) {
    return option?.value ?? "";
  }
  if (option?.useAppPreference) {
    const preferred = appPreferences[key];
    if (preferred !== undefined) {
      return coerceVncCatalogValue(catalog, preferred);
    }
    return catalog.defaultValue;
  }
  if (option) {
    return coerceVncCatalogValue(catalog, option.value);
  }
  const preferred = appPreferences[key];
  if (preferred !== undefined) {
    return coerceVncCatalogValue(catalog, preferred);
  }
  return catalog.defaultValue;
}

export function sanitizeVncAdvancedOptions(
  options: VncAdvancedOptions | undefined | null,
): VncAdvancedOptions {
  if (!options) {
    return {};
  }
  const next: VncAdvancedOptions = {};
  for (const [key, option] of Object.entries(options)) {
    if (!option) {
      continue;
    }
    const catalog = getVncExpertCatalogItem(key);
    if (!catalog) {
      next[key] = {
        value:
          typeof option.value === "boolean" ||
          typeof option.value === "number" ||
          typeof option.value === "string"
            ? option.value
            : "",
        useAppPreference: Boolean(option.useAppPreference),
      };
      continue;
    }
    next[key] = {
      value: coerceVncCatalogValue(catalog, option.value),
      useAppPreference: Boolean(option.useAppPreference),
    };
  }
  return next;
}
