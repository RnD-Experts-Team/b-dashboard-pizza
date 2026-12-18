import { isValidDateOnly, isPastDateUtc } from "@/lib/courses/dates";
import type { AssignAudience, AssignPayload } from "@/types/courses.types";

/**
 * The assign form as plain data, and the three things derived from it: whether it
 * may be sent, the request body, and a key that says "this preview was made for
 * exactly these inputs". `announce` rides along in the body but is not part of that key:
 * the preview is the same count either way, so flipping the switch keeps it. Pure: no React, no network, no clock except `now`.
 *
 * Rules (guide §7, docs/COURSES.md):
 *  - audience `stores`      → `stores[]` (store numbers)
 *  - audience `store_roles` → `roles[]`, and `stores[]` only to narrow it: no `stores` = EVERY store
 *  - audience `people`      → `user_ids[]`
 *  - `due_date` is YYYY-MM-DD, today or later, judged in UTC
 *  - always preview (`dry_run`) first; the Assign button follows `assignKey`
 */

export interface PickedPerson {
  id: number;
  name: string;
  email: string;
}

export interface AssignDraft {
  audience: AssignAudience;
  /** `stores`: the stores to give the course to. */
  stores: string[];
  /** `store_roles`: the roles that get it. */
  roles: string[];
  /** `store_roles`: every store, or only `roleStores`. */
  roleScope: "all" | "some";
  /** `store_roles` with scope `some`: the stores. */
  roleStores: string[];
  /** `people`: who, kept as objects so they stay named in the chips. */
  people: PickedPerson[];
  /** YYYY-MM-DD; empty until chosen. */
  dueDate: string;
  /** Send the announcement + notification to the people who get the course. On by default. */
  announce: boolean;
}

export const AUDIENCES: readonly AssignAudience[] = ["stores", "store_roles", "people"];

export function blankAssignDraft(): AssignDraft {
  return { audience: "stores", stores: [], roles: [], roleScope: "all", roleStores: [], people: [], dueDate: "", announce: true };
}

export type AudienceProblem = "noStores" | "noRoles" | "noRoleStores" | "noPeople";
export type DueProblem = "required" | "invalid" | "past";

export interface AssignErrors {
  audience?: AudienceProblem;
  dueDate?: DueProblem;
}

export interface AssignValidation {
  errors: AssignErrors;
  valid: boolean;
}

export function validateAssign(draft: AssignDraft, now: Date = new Date()): AssignValidation {
  const errors: AssignErrors = {};

  if (draft.audience === "stores" && draft.stores.length === 0) errors.audience = "noStores";
  if (draft.audience === "store_roles") {
    if (draft.roles.length === 0) errors.audience = "noRoles";
    else if (draft.roleScope === "some" && draft.roleStores.length === 0) errors.audience = "noRoleStores";
  }
  if (draft.audience === "people" && draft.people.length === 0) errors.audience = "noPeople";

  if (!draft.dueDate.trim()) errors.dueDate = "required";
  else if (!isValidDateOnly(draft.dueDate)) errors.dueDate = "invalid";
  else if (isPastDateUtc(draft.dueDate, now)) errors.dueDate = "past";

  return { errors, valid: Object.keys(errors).length === 0 };
}

/** The request body. Only the fields the chosen audience uses are sent. */
export function toAssignPayload(draft: AssignDraft, options: { dryRun: boolean }): AssignPayload {
  const base: AssignPayload = {
    audience: draft.audience,
    due_date: draft.dueDate,
    announce: draft.announce,
    ...(options.dryRun ? { dry_run: true } : {}),
  };
  switch (draft.audience) {
    case "stores":
      return { ...base, stores: [...draft.stores] };
    case "store_roles":
      return {
        ...base,
        roles: [...draft.roles],
        // Omitted (not empty) means "every store".
        ...(draft.roleScope === "some" ? { stores: [...draft.roleStores] } : {}),
      };
    case "people":
      return { ...base, user_ids: draft.people.map((p) => p.id) };
  }
}

/**
 * Identifies what a preview was made for. Order of the picks doesn't matter, and
 * fields the audience doesn't send don't count, so switching tabs and back keeps a
 * still-valid preview and any real change makes it stale.
 */
export function assignKey(draft: AssignDraft): string {
  const p = toAssignPayload(draft, { dryRun: true });
  const sorted = <T extends string | number>(list: T[] | undefined) => (list ? [...list].sort() : null);
  return JSON.stringify([p.audience, p.due_date, sorted(p.stores), sorted(p.roles), sorted(p.user_ids)]);
}

/** Add or remove one value, keeping the list free of duplicates. */
export function toggleIn<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Add or remove a person by id. */
export function togglePerson(list: PickedPerson[], person: PickedPerson): PickedPerson[] {
  return list.some((p) => p.id === person.id) ? list.filter((p) => p.id !== person.id) : [...list, person];
}

/** Does this preview leave anybody to give the course to? (`new` + `reactivate`.) */
export function hasRecipients(result: { new: number; reactivate: number }): boolean {
  return result.new + result.reactivate > 0;
}
