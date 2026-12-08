/**
 * The one place a checked value is narrowed to a record (C-13). Returns
 * undefined for anything that is not a plain object, so callers handle the
 * malformed case as a value (C-23).
 */
export function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  // Safe: the checks above leave only non-null, non-array objects, whose keys are strings.
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  return value as Record<string, unknown>;
}
