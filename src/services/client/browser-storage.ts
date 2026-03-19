export function ensureBrowserStorage() {
  if (typeof window === "undefined") {
    throw new Error("Browser storage is unavailable in current runtime.");
  }
  return window.localStorage;
}

export function readBrowserJson(key: string): unknown {
  try {
    const raw = ensureBrowserStorage().getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeBrowserJson(key: string, value: unknown) {
  ensureBrowserStorage().setItem(key, JSON.stringify(value));
}

export function removeBrowserStorage(key: string) {
  ensureBrowserStorage().removeItem(key);
}
