export type NormalizeRemotePathOptions = {
  forceAbsolute?: boolean;
};

export function normalizeRemotePath(
  path: string,
  options: NormalizeRemotePathOptions = {},
) {
  const { forceAbsolute = true } = options;
  const trimmed = path.trim().replace(/\\/g, "/");
  if (!trimmed) return "/";

  const isAbsolute = forceAbsolute || trimmed.startsWith("/");
  const segments = trimmed.split("/").filter(Boolean);
  const normalized: string[] = [];

  for (const segment of segments) {
    if (segment === ".") continue;
    if (segment === "..") {
      normalized.pop();
      continue;
    }
    normalized.push(segment);
  }

  const joined = normalized.join("/");
  if (!joined) {
    return "/";
  }
  return isAbsolute ? `/${joined}` : joined;
}

export function joinRemotePath(basePath: string, name: string) {
  const base = normalizeRemotePath(basePath);
  const trimmedName = name.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmedName) return base;
  return base === "/" ? `/${trimmedName}` : `${base}/${trimmedName}`;
}

export function getParentRemotePath(path: string) {
  const normalized = normalizeRemotePath(path);
  if (normalized === "/") return "/";
  const segments = normalized.split("/").filter(Boolean);
  segments.pop();
  return segments.length > 0 ? `/${segments.join("/")}` : "/";
}

export function getRemotePathName(path: string) {
  const normalized = normalizeRemotePath(path);
  if (normalized === "/") return "/";
  return normalized.split("/").filter(Boolean).at(-1) ?? "/";
}

export function buildAncestorPaths(path: string) {
  const normalized = normalizeRemotePath(path);
  if (normalized === "/") return ["/"];
  const segments = normalized.split("/").filter(Boolean);
  const paths = ["/"];
  segments.forEach((_, index) => {
    paths.push(`/${segments.slice(0, index + 1).join("/")}`);
  });
  return paths;
}

export function sortDirectoryPaths(left: string, right: string) {
  return getRemotePathName(left).localeCompare(getRemotePathName(right), undefined, {
    sensitivity: "base",
  });
}
