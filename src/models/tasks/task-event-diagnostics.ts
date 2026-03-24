import type { TaskRuntimeEvent } from "@models/tasks/task-model";

export type TaskEventFilter = "all" | "active" | "success" | "failed";

export type TaskFailureGroupKey =
  | "auth"
  | "timeout"
  | "network"
  | "command"
  | "scheduler"
  | "other";

export type TaskFailureGroup = {
  key: TaskFailureGroupKey;
  count: number;
  latestCreatedAt: number;
  latestMessage: string;
};

export type HighlightSegment = {
  text: string;
  match: boolean;
};

export type TaskMessagePreview = {
  text: string;
  truncated: boolean;
};

export function matchesTaskEventFilter(
  status: string,
  filter: TaskEventFilter,
) {
  if (filter === "all") {
    return true;
  }
  if (filter === "success") {
    return status === "completed" || status === "stepSuccess";
  }
  if (filter === "failed") {
    return status === "failed" || status === "stepFailed";
  }
  return status === "running" || status === "retrying";
}

export function getTaskEventSummary(events: TaskRuntimeEvent[]) {
  let active = 0;
  let success = 0;
  let failed = 0;

  for (const event of events) {
    if (matchesTaskEventFilter(event.status, "active")) {
      active += 1;
      continue;
    }
    if (matchesTaskEventFilter(event.status, "success")) {
      success += 1;
      continue;
    }
    if (matchesTaskEventFilter(event.status, "failed")) {
      failed += 1;
    }
  }

  return {
    total: events.length,
    active,
    success,
    failed,
  };
}

export function classifyTaskFailureGroup(
  event: TaskRuntimeEvent,
): TaskFailureGroupKey | null {
  if (!matchesTaskEventFilter(event.status, "failed")) {
    return null;
  }

  const lower = `${event.status} ${event.message}`.toLowerCase();

  if (containsAny(lower, [
    "scheduler only supports",
    "scheduler",
    "cron",
    "schedule",
    "调度",
    "排程",
  ])) {
    return "scheduler";
  }

  if (containsAny(lower, [
    "auth",
    "authentication",
    "permission denied",
    "access denied",
    "host key",
    "fingerprint",
    "publickey",
    "password",
    "认证",
    "認證",
    "权限",
    "權限",
    "密码",
    "密碼",
    "指纹",
    "指紋",
  ])) {
    return "auth";
  }

  if (containsAny(lower, [
    "timed out",
    "timeout",
    "deadline exceeded",
    "超时",
    "逾時",
  ])) {
    return "timeout";
  }

  if (containsAny(lower, [
    "connection refused",
    "connection reset",
    "network",
    "broken pipe",
    "unreachable",
    "resolve",
    "dns",
    "transport",
    "rpc",
    "connect",
    "连接",
    "連線",
    "网络",
    "網路",
    "拒绝连接",
    "拒絕連線",
  ])) {
    return "network";
  }

  if (containsAny(lower, [
    "exit code",
    "command exited",
    "not found",
    "no such file",
    "syntax error",
    "command",
    "命令",
    "指令",
    "未找到",
    "找不到",
    "退出码",
    "退出碼",
  ])) {
    return "command";
  }

  return "other";
}

export function buildTaskFailureGroups(events: TaskRuntimeEvent[]) {
  const grouped = new Map<TaskFailureGroupKey, TaskFailureGroup>();

  for (const event of events) {
    const key = classifyTaskFailureGroup(event);
    if (!key) {
      continue;
    }
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
      if (event.createdAt >= existing.latestCreatedAt) {
        existing.latestCreatedAt = event.createdAt;
        existing.latestMessage = event.message;
      }
      continue;
    }
    grouped.set(key, {
      key,
      count: 1,
      latestCreatedAt: event.createdAt,
      latestMessage: event.message,
    });
  }

  return [...grouped.values()].sort((left, right) => {
    if (right.count !== left.count) {
      return right.count - left.count;
    }
    return right.latestCreatedAt - left.latestCreatedAt;
  });
}

export function matchesTaskEventQuery(
  event: TaskRuntimeEvent,
  query: string,
) {
  const terms = getSearchTerms(query);
  if (terms.length === 0) {
    return true;
  }

  const haystack = `${event.status} ${event.taskName} ${event.message}`.toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function highlightTextSegments(text: string, query: string) {
  const terms = getSearchTerms(query);
  if (terms.length === 0 || !text) {
    return [{ text, match: false }] satisfies HighlightSegment[];
  }

  const pattern = terms.map(escapeRegExp).join("|");
  const regex = new RegExp(`(${pattern})`, "ig");
  const segments: HighlightSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(regex)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({
        text: text.slice(lastIndex, index),
        match: false,
      });
    }
    segments.push({
      text: match[0],
      match: true,
    });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({
      text: text.slice(lastIndex),
      match: false,
    });
  }

  return segments.length > 0 ? segments : [{ text, match: false }];
}

export function buildTaskMessagePreview(
  message: string,
  options: { maxChars?: number; maxLines?: number } = {},
): TaskMessagePreview {
  const { maxChars = 220, maxLines = 4 } = options;
  const normalized = message.trim();
  if (!normalized) {
    return { text: "--", truncated: false };
  }

  const lines = normalized.split(/\r?\n/);
  const slicedLines = lines.slice(0, maxLines);
  let preview = slicedLines.join("\n");
  let truncated = lines.length > maxLines;

  if (preview.length > maxChars) {
    preview = `${preview.slice(0, maxChars).trimEnd()}...`;
    truncated = true;
  } else if (truncated) {
    preview = `${preview.trimEnd()}\n...`;
  }

  return { text: preview, truncated };
}

function containsAny(value: string, patterns: string[]) {
  return patterns.some((pattern) => value.includes(pattern));
}

function getSearchTerms(query: string) {
  return [...new Set(query.toLowerCase().split(/\s+/).map((term) => term.trim()).filter(Boolean))];
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
