import type { TaskDraft, TaskStep } from "@models/tasks/task-model";

type ParsedCronField = Set<number>;

type ParsedCronExpression = {
  minute: ParsedCronField;
  hour: ParsedCronField;
  dayOfMonth: ParsedCronField;
  month: ParsedCronField;
  dayOfWeek: ParsedCronField;
  dayOfMonthWildcard: boolean;
  dayOfWeekWildcard: boolean;
};

export type TaskSchedulePreview = {
  valid: boolean;
  error: string | null;
  nextRunAt: number | null;
};

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createStep(
  scriptId: string,
  condition: TaskStep["condition"] = "always",
): TaskStep {
  return {
    id: createId("step"),
    scriptId,
    condition,
  };
}

export function createDefaultTaskDraft(
  defaultConnectionId: string,
  defaultScriptId: string,
): TaskDraft {
  return {
    name: "",
    connectionId: defaultConnectionId,
    cronExpression: "0 * * * *",
    enabled: true,
    steps: [createStep(defaultScriptId, "always")],
  };
}

export function normalizeTaskDraft(draft: TaskDraft): TaskDraft {
  return {
    ...draft,
    name: draft.name.trim(),
    cronExpression: draft.cronExpression.trim(),
    steps: draft.steps.map((step, index) => ({
      ...step,
      condition: index === 0 ? "always" : step.condition,
    })),
  };
}

function createCronError(message: string): TaskSchedulePreview {
  return {
    valid: false,
    error: message,
    nextRunAt: null,
  };
}

function parseCronValue(
  raw: string,
  min: number,
  max: number,
  normalizer?: (value: number) => number,
) {
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    return null;
  }
  const normalized = normalizer ? normalizer(value) : value;
  if (normalized < min || normalized > max) {
    return null;
  }
  return normalized;
}

function expandCronToken(
  token: string,
  min: number,
  max: number,
  normalizer?: (value: number) => number,
) {
  const values = new Set<number>();
  const trimmed = token.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed === "*") {
    for (let value = min; value <= max; value += 1) {
      values.add(value);
    }
    return values;
  }

  const [rangePart, stepPart] = trimmed.split("/");
  const step = stepPart === undefined ? 1 : Number(stepPart);
  if (!Number.isInteger(step) || step <= 0) {
    return null;
  }

  let start = min;
  let end = max;

  if (rangePart !== "*") {
    if (rangePart.includes("-")) {
      const [startRaw, endRaw] = rangePart.split("-");
      const parsedStart = parseCronValue(startRaw, min, max, normalizer);
      const parsedEnd = parseCronValue(endRaw, min, max, normalizer);
      if (parsedStart === null || parsedEnd === null || parsedStart > parsedEnd) {
        return null;
      }
      start = parsedStart;
      end = parsedEnd;
    } else {
      const parsedValue = parseCronValue(rangePart, min, max, normalizer);
      if (parsedValue === null) {
        return null;
      }
      start = parsedValue;
      end = stepPart === undefined ? parsedValue : max;
    }
  }

  for (let value = start; value <= end; value += step) {
    values.add(normalizer ? normalizer(value) : value);
  }

  return values;
}

function parseCronField(
  raw: string,
  min: number,
  max: number,
  normalizer?: (value: number) => number,
) {
  const values = new Set<number>();
  const tokens = raw.split(",");
  for (const token of tokens) {
    const expanded = expandCronToken(token, min, max, normalizer);
    if (!expanded || expanded.size === 0) {
      return null;
    }
    for (const value of expanded) {
      values.add(value);
    }
  }
  return values;
}

function parseCronExpression(expression: string): ParsedCronExpression | null {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) {
    return null;
  }

  const minute = parseCronField(fields[0]!, 0, 59);
  const hour = parseCronField(fields[1]!, 0, 23);
  const dayOfMonth = parseCronField(fields[2]!, 1, 31);
  const month = parseCronField(fields[3]!, 1, 12);
  const dayOfWeek = parseCronField(
    fields[4]!,
    0,
    6,
    (value) => (value === 7 ? 0 : value),
  );

  if (!minute || !hour || !dayOfMonth || !month || !dayOfWeek) {
    return null;
  }

  return {
    minute,
    hour,
    dayOfMonth,
    month,
    dayOfWeek,
    dayOfMonthWildcard: fields[2] === "*",
    dayOfWeekWildcard: fields[4] === "*",
  };
}

function matchesCron(parsed: ParsedCronExpression, candidate: Date) {
  const minute = candidate.getMinutes();
  const hour = candidate.getHours();
  const dayOfMonth = candidate.getDate();
  const month = candidate.getMonth() + 1;
  const dayOfWeek = candidate.getDay();

  if (
    !parsed.minute.has(minute) ||
    !parsed.hour.has(hour) ||
    !parsed.month.has(month)
  ) {
    return false;
  }

  const matchesDayOfMonth = parsed.dayOfMonth.has(dayOfMonth);
  const matchesDayOfWeek = parsed.dayOfWeek.has(dayOfWeek);

  if (parsed.dayOfMonthWildcard && parsed.dayOfWeekWildcard) {
    return true;
  }
  if (parsed.dayOfMonthWildcard) {
    return matchesDayOfWeek;
  }
  if (parsed.dayOfWeekWildcard) {
    return matchesDayOfMonth;
  }

  return matchesDayOfMonth || matchesDayOfWeek;
}

function findNextCronOccurrence(parsed: ParsedCronExpression, from = new Date()) {
  const candidate = new Date(from);
  candidate.setSeconds(0, 0);
  candidate.setMinutes(candidate.getMinutes() + 1);

  const maxIterations = 60 * 24 * 366;
  for (let index = 0; index < maxIterations; index += 1) {
    if (matchesCron(parsed, candidate)) {
      return candidate;
    }
    candidate.setMinutes(candidate.getMinutes() + 1);
  }

  return null;
}

export function getTaskSchedulePreview(
  expression: string,
  isEnglish: boolean,
): TaskSchedulePreview {
  const normalized = expression.trim();
  if (!normalized) {
    return createCronError(
      isEnglish ? "Cron expression is required." : "请填写 Cron 表达式。",
    );
  }

  const parsed = parseCronExpression(normalized);
  if (!parsed) {
    return createCronError(
      isEnglish
        ? "Invalid cron expression. Use 5 fields like: 0 * * * *"
        : "Cron 表达式格式无效，请使用 5 段格式，例如：0 * * * *",
    );
  }

  const nextRun = findNextCronOccurrence(parsed);
  if (!nextRun) {
    return createCronError(
      isEnglish
        ? "Unable to resolve the next run time from this cron expression."
        : "无法从当前 Cron 表达式解析出下一次触发时间。",
    );
  }

  return {
    valid: true,
    error: null,
    nextRunAt: nextRun.getTime(),
  };
}
