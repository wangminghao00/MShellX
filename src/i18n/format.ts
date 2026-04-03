import type { Locale } from "./messages";

type DateInput = number | Date;

const RELATIVE_TIME_FORMAT_OPTIONS: Intl.RelativeTimeFormatOptions = {
  numeric: "auto",
  style: "narrow",
};

function toDate(value: DateInput) {
  return value instanceof Date ? value : new Date(value);
}

function toTimestamp(value: DateInput) {
  return value instanceof Date ? value.getTime() : value;
}

export function createLocaleDateTimeFormatter(
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(locale, options);
}

export function formatLocaleDateTime(
  value: DateInput,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
) {
  return createLocaleDateTimeFormatter(locale, options).format(toDate(value));
}

export function formatLocaleRelativeTime(
  value: DateInput,
  locale: Locale,
  now = Date.now(),
) {
  const formatter = new Intl.RelativeTimeFormat(
    locale,
    RELATIVE_TIME_FORMAT_OPTIONS,
  );
  const diffMs = toTimestamp(value) - now;
  const diffSeconds = diffMs / 1000;
  const absSeconds = Math.abs(diffSeconds);

  if (absSeconds < 45) {
    return formatter.format(0, "second");
  }

  const diffMinutes = diffSeconds / 60;
  const absMinutes = Math.abs(diffMinutes);
  if (absMinutes < 45) {
    return formatter.format(Math.round(diffMinutes), "minute");
  }

  const diffHours = diffMinutes / 60;
  const absHours = Math.abs(diffHours);
  if (absHours < 22) {
    return formatter.format(Math.round(diffHours), "hour");
  }

  const diffDays = diffHours / 24;
  const absDays = Math.abs(diffDays);
  if (absDays < 26) {
    return formatter.format(Math.round(diffDays), "day");
  }

  const diffMonths = diffDays / 30;
  const absMonths = Math.abs(diffMonths);
  if (absMonths < 11) {
    return formatter.format(Math.round(diffMonths), "month");
  }

  const diffYears = diffDays / 365;
  return formatter.format(Math.round(diffYears), "year");
}
