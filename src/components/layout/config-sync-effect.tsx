"use client";

import { useConfigSync } from "@hooks/app/use-config-sync";
import { useTheme } from "@hooks/app/use-theme";

export function ConfigSync() {
  useConfigSync();
  useTheme(); // Apply theme CSS variables
  return null;
}
