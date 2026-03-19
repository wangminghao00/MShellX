import {
  isScriptRecord,
  sortScripts,
  type ScriptRecord,
} from "@models/scripts/script-model";
import {
  ensureBrowserStorage,
  readBrowserJson,
  writeBrowserJson,
} from "@services/client/browser-storage";

export const SCRIPTS_STORAGE_KEY = "mshellx-scripts-v1";

export function ensureScriptsStorage() {
  return ensureBrowserStorage();
}

export function loadScriptRecordsFromStorage(): ScriptRecord[] {
  const parsed = readBrowserJson(SCRIPTS_STORAGE_KEY);
  return Array.isArray(parsed) ? sortScripts(parsed.filter(isScriptRecord)) : [];
}

export function saveScriptRecordsToStorage(items: ScriptRecord[]) {
  writeBrowserJson(SCRIPTS_STORAGE_KEY, sortScripts(items));
}
