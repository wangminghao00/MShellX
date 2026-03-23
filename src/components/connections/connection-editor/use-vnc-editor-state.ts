"use client";

import { useMemo, useState } from "react";
import type { ConnectionConfigDraft, VncAdvancedOptionValue } from "@models/connections/connection-types";
import {
  VNC_EXPERT_CATALOG_V1,
  coerceVncCatalogValue,
  getVncExpertCatalogItem,
  resolveVncOptionValue,
} from "@models/connections/vnc-expert-catalog";
import type { DraftSetter, SectionId } from "./shared";

export const ENCRYPTION_POLICY_OPTIONS = [
  { value: "serverChoice", en: "Let VNC server choose", zh: "由 VNC 服务器决定" },
  { value: "alwaysMaximum", en: "Always maximum", zh: "始终最高加密" },
  { value: "alwaysOn", en: "Always on", zh: "濮嬬粓鍚敤鍔犲瘑" },
  { value: "preferOn", en: "Prefer on", zh: "浼樺厛鍚敤鍔犲瘑" },
  { value: "preferOff", en: "Prefer off", zh: "浼樺厛鍏抽棴鍔犲瘑" },
] as const;

export const AUTH_MODE_OPTIONS = [
  { value: "auto", en: "Auto", zh: "鑷姩" },
  { value: "vncPassword", en: "Password", zh: "仅密码" },
  { value: "userPass", en: "Username + Password", zh: "用户名 + 密码" },
  { value: "none", en: "No authentication", zh: "鏃犻渶璁よ瘉" },
  { value: "sso", en: "Single sign-on", zh: "鍗曠偣鐧诲綍" },
  { value: "smartcard", en: "Smartcard / certificate", zh: "鏅鸿兘鍗?/ 璇佷功" },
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

export function useVncEditorState(args: {
  activeSection: SectionId;
  draft: ConnectionConfigDraft;
  setDraft: DraftSetter;
  vncAppPreferences: Record<string, string | number | boolean>;
}) {
  const { activeSection, draft, setDraft, vncAppPreferences } = args;
  const [filterKeyword, setFilterKeyword] = useState("");
  const [selectedParameter, setSelectedParameter] = useState<string | null>(
    VNC_EXPERT_CATALOG_V1[0]?.key ?? null,
  );

  const filteredCatalog = useMemo(() => {
    const query = filterKeyword.trim().toLowerCase();
    if (!query) {
      return VNC_EXPERT_CATALOG_V1;
    }
    return VNC_EXPERT_CATALOG_V1.filter(
      (item) =>
        item.key.toLowerCase().includes(query) ||
        item.label.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query),
    );
  }, [filterKeyword]);

  const resolvedSelectedParameter = useMemo(() => {
    if (!selectedParameter) {
      return filteredCatalog[0]?.key ?? null;
    }
    if (filteredCatalog.some((item) => item.key === selectedParameter)) {
      return selectedParameter;
    }
    return filteredCatalog[0]?.key ?? null;
  }, [filteredCatalog, selectedParameter]);

  const selectedCatalogItem = resolvedSelectedParameter
    ? getVncExpertCatalogItem(resolvedSelectedParameter)
    : undefined;

  const selectedOption = resolvedSelectedParameter
    ? draft.vncAdvancedOptions[resolvedSelectedParameter]
    : undefined;

  const selectedMappedFieldValue =
    selectedCatalogItem?.mappedField !== undefined
      ? (draft as unknown as Record<string, unknown>)[selectedCatalogItem.mappedField]
      : undefined;

  const selectedEffectiveValue = selectedCatalogItem
    ? selectedOption
      ? resolveVncOptionValue(
          selectedCatalogItem.key,
          selectedOption,
          vncAppPreferences,
        )
      : selectedMappedFieldValue !== undefined &&
          (typeof selectedMappedFieldValue === "string" ||
            typeof selectedMappedFieldValue === "number" ||
            typeof selectedMappedFieldValue === "boolean")
        ? selectedMappedFieldValue
        : resolveVncOptionValue(selectedCatalogItem.key, undefined, vncAppPreferences)
    : "";

  const updateExpertValue = (
    parameterKey: string,
    rawValue: unknown,
    options: { useAppPreference?: boolean } = {},
  ) => {
    const catalog = getVncExpertCatalogItem(parameterKey);
    if (!catalog) {
      return;
    }

    const useAppPreference =
      options.useAppPreference ??
      draft.vncAdvancedOptions[parameterKey]?.useAppPreference ??
      false;
    const coercedValue = coerceVncCatalogValue(catalog, rawValue);

    setDraft((prev) => {
      const next = {
        ...prev,
        vncSchemaVersion: 2 as const,
        vncAdvancedOptions: {
          ...prev.vncAdvancedOptions,
          [parameterKey]: {
            value: coercedValue,
            useAppPreference,
          },
        },
      } as typeof prev & Record<string, unknown>;

      if (catalog.mappedField) {
        const mappedValue = useAppPreference
          ? resolveVncOptionValue(
              parameterKey,
              { value: coercedValue, useAppPreference: true },
              vncAppPreferences,
            )
          : coercedValue;
        next[catalog.mappedField] = mappedValue;
      }
      return next;
    });
  };

  const activeTab = activeSection === "vncOptions"
    ? "options"
    : activeSection === "vncExpert"
      ? "expert"
      : "general";

  const showUsername = draft.vncAuthMode === "auto" || draft.vncAuthMode === "userPass";
  const showPassword =
    draft.vncAuthMode === "auto" ||
    draft.vncAuthMode === "vncPassword" ||
    draft.vncAuthMode === "userPass";
  const showAuthPlaceholder =
    draft.vncAuthMode === "sso" || draft.vncAuthMode === "smartcard";

  return {
    filterKeyword,
    setFilterKeyword,
    filteredCatalog,
    resolvedSelectedParameter,
    selectedCatalogItem,
    selectedOption,
    selectedEffectiveValue,
    updateExpertValue,
    selectedParameter,
    setSelectedParameter,
    activeTab,
    showUsername,
    showPassword,
    showAuthPlaceholder,
  };
}
