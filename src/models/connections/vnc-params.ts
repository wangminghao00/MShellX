import vncParamsManifestJson from "../../shared/vnc/vnc-params.manifest.json";

type VncParamScalar = string | number | boolean;

export type VncParamType = "string" | "integer" | "boolean" | "enum";

export type VncParamManifestEntry = {
  type: VncParamType;
  default: VncParamScalar;
  group: string;
  section: "general" | "security" | "viewer" | "performance";
  launch: boolean;
  enumValues?: string[];
  secret?: boolean;
  file?: boolean;
  path?: boolean;
};

export type VncParamsManifest = Record<string, VncParamManifestEntry>;
export type VncParams = Record<string, VncParamScalar>;
export type VncSecretRefs = Record<string, string | null | undefined>;

export type VncConfig = {
  params: VncParams;
  secretRefs: VncSecretRefs;
};

export const vncParamsManifest = vncParamsManifestJson as VncParamsManifest;
export const vncParamKeys = Object.keys(vncParamsManifest);

export function createDefaultVncParams(): VncParams {
  const params: VncParams = {};
  for (const key of vncParamKeys) {
    params[key] = vncParamsManifest[key].default;
  }
  return params;
}

export function createDefaultVncConfig(): VncConfig {
  return {
    params: createDefaultVncParams(),
    secretRefs: {},
  };
}

export function normalizeVncParamValue(key: string, value: unknown): VncParamScalar {
  const entry = vncParamsManifest[key];
  if (!entry) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return value;
    }
    return "";
  }

  if (entry.type === "boolean") {
    return value === true || value === "true" || value === 1;
  }

  if (entry.type === "integer") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.round(parsed) : Number(entry.default);
  }

  if (typeof value !== "string") {
    return String(value ?? entry.default);
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return String(entry.default);
  }

  if (entry.type === "enum" && Array.isArray(entry.enumValues) && entry.enumValues.length > 0) {
    const matched = entry.enumValues.find(
      (candidate) => candidate.toLowerCase() === trimmed.toLowerCase(),
    );
    return matched ?? String(entry.default);
  }

  return trimmed;
}

export function normalizeVncParams(input: unknown): VncParams {
  const source =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const params = createDefaultVncParams();
  for (const key of vncParamKeys) {
    params[key] = normalizeVncParamValue(key, source[key]);
  }
  return params;
}

export function normalizeVncSecretRefs(input: unknown): VncSecretRefs {
  const source =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const refs: VncSecretRefs = {};
  for (const key of vncParamKeys) {
    if (typeof source[key] !== "string") {
      continue;
    }
    const trimmed = source[key].trim();
    refs[key] = trimmed ? trimmed : null;
  }
  return refs;
}

export function normalizeVncConfig(input: unknown): VncConfig {
  const source =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  return {
    params: normalizeVncParams(source.params),
    secretRefs: normalizeVncSecretRefs(source.secretRefs),
  };
}

export function getVncManifestEntry(key: string) {
  return vncParamsManifest[key];
}

export function isSecretVncParam(key: string): boolean {
  return Boolean(vncParamsManifest[key]?.secret);
}

export function isTruthyVncParam(value: VncParamScalar): boolean {
  return value === true;
}

export function vncParamValueToString(value: VncParamScalar): string {
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  return String(value);
}
