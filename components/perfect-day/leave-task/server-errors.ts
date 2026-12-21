import { PerfectDayError } from "@/lib/api/services/perfect-day.service";

/** What a failed write says: the general message, and Data's messages per field (a 422). */
export interface Failure {
  message: string;
  fields: Record<string, string[]>;
}

export function failureOf(err: unknown): Failure {
  if (err instanceof PerfectDayError) return { message: err.message, fields: err.fieldErrors };
  return { message: err instanceof Error ? err.message : "", fields: {} };
}

/** The first message Data gave for any field starting with one of these names ("files" also covers "files.0"). */
export function fieldText(fields: Record<string, string[]>, names: string[]): string | null {
  const key = Object.keys(fields).find((field) => names.some((name) => field === name || field.startsWith(`${name}.`)));
  return key ? (fields[key]?.[0] ?? null) : null;
}

const FIELD_NAMES = ["title", "details", "appears_at", "due_at", "for_user_id", "files"];

/** True when the 422 named none of the form's fields, so its general message must be shown instead. */
export const hasUnplacedFailure = (failure: Failure): boolean => !fieldText(failure.fields, FIELD_NAMES);
