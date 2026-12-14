/**
 * Newest first by WHEN a record happened, then by id. An edit (MAINTENANCE §7)
 * keeps the time of the version it replaced but gets a new, higher id, so
 * sorting by id alone would make an edited older record look like the latest.
 * Wire timestamps share one ISO format, so they compare as text.
 */
export function newestFirst<T extends { id: number }>(at: (row: T) => string | null | undefined): (a: T, b: T) => number {
  return (a, b) => (at(b) ?? "").localeCompare(at(a) ?? "") || b.id - a.id;
}
