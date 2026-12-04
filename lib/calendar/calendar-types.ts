/**
 * The event "Type" list (FRONTEND_UPDATE_2026-11-30): what a super admin manages and everyone
 * picks from when they add an event or task. Pure functions — no React, no network.
 *
 * Toolbox keeps the list (`GET /calendar/types`; deleted types leave it). An event is created
 * with `calendar_type_id` from it — never the old free-text `category`, which is now a 422.
 * Showing a type is unchanged: events and the feed carry its NAME as `category`.
 *
 * Two kinds of type (user-requested 2026-12-01):
 *  - STANDARD types — the twelve the calendar already has (Maintenance, Staff, Cleaning … Company;
 *    `DEFAULT_TYPES`). They are there by default, listed first, and never renamed or deleted.
 *  - the super admin's OWN types — added after them, and the only ones with rename and delete.
 * The server holds both in the same list; it marks a standard one `is_default: true`
 * (`docs/BACKEND-CALENDAR-DEFAULT-TYPES.md`). Until it does, a row whose NAME is a standard name is
 * treated as one, and a standard type the server doesn't hold yet shows up disabled (nothing to send).
 */

import { HIDDEN_CATEGORIES, type CategoryKey } from "./types";

export interface CalendarType {
  id: number;
  name: string;
  /** A standard type: part of the calendar itself, so it can't be renamed or deleted. */
  isDefault: boolean;
}

/**
 * The standard types, in the order of the calendar's type chips (without "Other", which only collects
 * the super admin's own). `name` is exactly what the server must hold: the feed carries it back as the
 * event's `category`, and `customTypeOf` (feed-map.ts) files it under `key`. `check-default-types` pins
 * that every name resolves to its key.
 */
export const DEFAULT_TYPES: readonly { key: CategoryKey; name: string }[] = [
  { key: "maintenance", name: "Maintenance" },
  { key: "shift", name: "Staff" },
  { key: "cleaning", name: "Cleaning" },
  { key: "dough", name: "Dough" },
  { key: "data", name: "Data entry" },
  { key: "inventory", name: "Inventory" },
  { key: "tasks", name: "Tasks" },
  { key: "reminders", name: "My reminders" },
  { key: "sales", name: "Sales" },
  { key: "birthday", name: "Birthdays" },
  { key: "milestone", name: "Team" },
  { key: "meeting", name: "Company" },
];

/** A type's name: 1 to 40 characters after trimming, unique ignoring case (the server enforces both). */
export const TYPE_NAME_MAX = 40;

/** Case- and space-insensitive key, the way the server compares names ("Health  Inspection" = "health inspection"). */
export const typeNameKey = (name: string): string => name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

const DEFAULT_BY_NAME = new Map(DEFAULT_TYPES.map((d) => [typeNameKey(d.name), d]));

/** Is this a standard type: flagged by the server, or named like one. */
export const isStandardType = (type: Pick<CalendarType, "name" | "isDefault">): boolean =>
  type.isDefault || DEFAULT_BY_NAME.has(typeNameKey(type.name));

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** One `{ id, name, is_default }`, or null when it isn't one. Reads `{ data: {…} }` or the bare object. */
export function parseType(body: unknown): CalendarType | null {
  const row = isRecord(body) && isRecord(body.data) ? body.data : body;
  if (!isRecord(row)) return null;
  const id = typeof row.id === "number" ? row.id : typeof row.id === "string" && row.id.trim() !== "" ? Number(row.id) : NaN;
  const name = typeof row.name === "string" ? row.name.trim() : "";
  if (!Number.isInteger(id) || id <= 0 || !name) return null;
  // `is_default` is the contract; a server that has no flag yet sends none, and the name decides.
  const flag = row.is_default ?? row.isDefault;
  return { id, name, isDefault: flag === true || flag === 1 || flag === "1" };
}

/** `{ data: [{ id, name }, …] }` → the types, by name (the server sorts too; this keeps a stray order out). */
export function parseTypeList(body: unknown): CalendarType[] {
  const rows = isRecord(body) && Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
  return sortTypes(rows.flatMap((r) => parseType(r) ?? []));
}

/** By name, ignoring case (like the server). */
export function sortTypes(types: readonly CalendarType[]): CalendarType[] {
  return [...types].sort((a, b) => typeNameKey(a.name).localeCompare(typeNameKey(b.name)) || a.id - b.id);
}

/** A standard type as the pickers show it. `type` is the server's row, or null when the server doesn't hold it yet. */
export interface StandardOption {
  /** The calendar type it files under (its label comes from `calendar.categories`); null for a default only the server knows. */
  key: CategoryKey | null;
  name: string;
  type: CalendarType | null;
}

export interface SplitTypes {
  /** Every standard type, in the chips' order — present on the server or not. */
  standard: StandardOption[];
  /** The standard types the server doesn't hold yet (nothing to send for them). */
  missing: StandardOption[];
  /** The super admin's own types, by name: the only ones that can be renamed or deleted. */
  custom: CalendarType[];
}

/**
 * The server's list → the standard types first (all of them the calendar shows — `HIDDEN_CATEGORIES` are left out,
 * so Data entry is not offered for now; a server row named like one is still "standard", never the admin's own),
 * then the admin's own.
 */
export function splitTypes(types: readonly CalendarType[]): SplitTypes {
  const byName = new Map(types.map((t) => [typeNameKey(t.name), t]));
  const standard: StandardOption[] = DEFAULT_TYPES.filter((d) => !HIDDEN_CATEGORIES.includes(d.key)).map((d) => ({
    key: d.key,
    name: d.name,
    type: byName.get(typeNameKey(d.name)) ?? null,
  }));
  // A default the server added that this build doesn't know: still standard, named as the server says.
  for (const t of sortTypes(types)) {
    if (t.isDefault && !DEFAULT_BY_NAME.has(typeNameKey(t.name))) standard.push({ key: null, name: t.name, type: t });
  }
  return { standard, missing: standard.filter((s) => !s.type), custom: sortTypes(types.filter((t) => !isStandardType(t))) };
}

/* ── The types as filters (the type chips and the Filter list) ── */

/** A filter: one of the calendar's own categories, or `type:<name key>` for a super admin's own type. */
export type FilterKey = CategoryKey | `type:${string}`;

export const isCustomFilterKey = (key: string): key is `type:${string}` => key.startsWith("type:");

/**
 * A type name as an event carries it, for matching: ignoring case, spaces, "_" and "-" — the same
 * comparison `customTypeOf` (feed-map.ts) uses, so "deep_clean" on an event meets "Deep clean" on the list.
 */
export const customTypeKey = (name: string): string => name.normalize("NFKC").toLowerCase().replace(/[\s_-]+/g, " ").trim();

export interface CustomFilterType {
  key: `type:${string}`;
  label: string;
}

/**
 * The super admin's own types as filters, by name — what `GET /calendar/types` holds minus the standard types
 * (those are the calendar's own chips). Only types on the list get a chip of their own: an event whose type name is not on
 * it (an old free-text one, or a type since deleted) stays under "Other", so the row can't fill up with stray names.
 */
export function customFilterTypes(types: readonly CalendarType[]): CustomFilterType[] {
  const seen = new Set<string>();
  const out: CustomFilterType[] = [];
  for (const t of sortTypes(types)) {
    if (isStandardType(t)) continue;
    const key = `type:${customTypeKey(t.name)}` as const;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label: t.name });
  }
  return out;
}

/** Which filter an event sits under: its own category, or its custom type's chip when that type is on the list (`managed`). */
export function filterKeyOf(ev: { category: CategoryKey; typeLabel?: string }, managed: ReadonlySet<string>): FilterKey {
  if (ev.category !== "other" || !ev.typeLabel) return ev.category;
  const key = `type:${customTypeKey(ev.typeLabel)}` as const;
  return managed.has(key) ? key : "other";
}

export type TypeNameProblem = "required" | "tooLong" | "duplicate";

/**
 * What is wrong with a name before it is sent, or null. `ignoreId`: the type being renamed (it may keep
 * its own name, or change only its case). A standard name is taken even when the server doesn't hold
 * that type yet. The server stays the judge: this only saves a round trip.
 */
export function checkTypeName(name: string, existing: readonly CalendarType[], ignoreId?: number): TypeNameProblem | null {
  const trimmed = name.trim();
  if (!trimmed) return "required";
  if (trimmed.length > TYPE_NAME_MAX) return "tooLong";
  const key = typeNameKey(trimmed);
  if (DEFAULT_BY_NAME.has(key)) return "duplicate";
  return existing.some((t) => t.id !== ignoreId && typeNameKey(t.name) === key) ? "duplicate" : null;
}
