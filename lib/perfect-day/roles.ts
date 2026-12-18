/* ────────────────────────────────────────────────────────────────────────── */
/*  Approver roles as words: a report waits for ANY one of its roles, so the  */
/*  list reads "Upper MGMT or Schedule Specialist" (in Arabic, with "أو").    */
/* ────────────────────────────────────────────────────────────────────────── */

/** The roles that may decide, joined with the locale's "or"; "" when there are none (or the field is missing). */
export function anyOfRoles(roles: readonly string[] | null | undefined, locale: string): string {
  if (!roles || roles.length === 0) return "";
  return new Intl.ListFormat(locale, { style: "long", type: "disjunction" }).format(roles);
}

/** The roles of a raw list: non-empty strings only, in the order given. */
export function roleList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((role): role is string => typeof role === "string" && role.trim() !== "");
}
