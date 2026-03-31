/**
 * Toggle an item in an array: add if absent, remove if present.
 */
export function toggleArrayItem<T>(array: T[], item: T): T[] {
  return array.includes(item)
    ? array.filter((element) => element !== item)
    : [...array, item];
}

/**
 * Parse a newline/comma-separated string into a deduplicated array of trimmed non-empty strings.
 */
export function parseDelimitedList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  );
}
