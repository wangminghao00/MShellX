import {
  sortScripts,
  type ScriptRecord,
} from "@models/scripts/script-model";
import {
  ensureScriptsStorage,
  loadScriptRecordsFromStorage,
  saveScriptRecordsToStorage,
} from "./scripts-storage";

export const SCRIPTS_CHANGED_EVENT = "mshellx:scripts-changed";

function ensureBrowserStorage() {
  return ensureScriptsStorage();
}

function cloneRecord(record: ScriptRecord): ScriptRecord {
  return {
    ...record,
    commands: [...record.commands],
  };
}

async function persist(records: ScriptRecord[]) {
  ensureBrowserStorage();
  saveScriptRecordsToStorage(records);
  window.dispatchEvent(new CustomEvent(SCRIPTS_CHANGED_EVENT));
}

export async function listScripts() {
  ensureBrowserStorage();
  return loadScriptRecordsFromStorage().map(cloneRecord);
}

export async function getScript(id: string) {
  const records = await listScripts();
  return records.find((record) => record.id === id) ?? null;
}

export async function createScript(record: ScriptRecord) {
  const records = await listScripts();
  const next = sortScripts([cloneRecord(record), ...records.filter((item) => item.id !== record.id)]);
  await persist(next);
  return cloneRecord(record);
}

export async function updateScript(id: string, patch: Partial<ScriptRecord>) {
  const records = await listScripts();
  const current = records.find((record) => record.id === id);
  if (!current) {
    throw new Error(`Script not found: ${id}`);
  }
  const updated: ScriptRecord = {
    ...current,
    ...patch,
    id,
    commands: patch.commands ? [...patch.commands] : [...current.commands],
  };
  const next = records.map((record) => (record.id === id ? updated : record));
  await persist(next);
  return cloneRecord(updated);
}

export async function deleteScript(id: string) {
  const records = await listScripts();
  const next = records.filter((record) => record.id !== id);
  await persist(next);
}

export async function replaceScripts(records: ScriptRecord[]) {
  await persist(records.map(cloneRecord));
  return listScripts();
}
