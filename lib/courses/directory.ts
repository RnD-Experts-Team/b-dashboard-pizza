import type { PickedPerson } from "@/lib/courses/assign";

/**
 * The people directory behind the "Choose people" dialog, as plain data.
 *
 * `GET course-audience` can only SEARCH people by name (2+ characters, 10 at a
 * time, no store or role filter), so the dialog's "By store" and "Specialists" lists
 * come from the account directory (`GET /users`, which carries each person's store
 * grants and global roles). Both services identify a person by the same user id.
 *
 * Pure: no React, no network.
 */

/** One user as `GET /users` sends it (only the fields read here). */
export interface RawDirectoryUser {
  id: number | string;
  name?: string | null;
  email?: string | null;
  roles?: Array<{ name?: string | null }> | null;
  stores?: Array<{
    store?: { id?: string | number; store_id?: string; storeId?: string } | null;
    roles?: Array<{ name?: string | null }> | null;
  }> | null;
}

/**
 * Where a person is listed under "By store":
 * - `staff`  works at some stores: listed under each of them.
 * - `wide`   holds a company-wide specialist role (Cleaning Specialist…): reaches
 *             every store, so not repeated under each one.
 * - `admin`  a super-admin: reaches everything, so only found by name.
 * Anyone who holds a specialist role (company-wide or at a store) is ALSO listed
 * under Specialists, whatever their kind.
 */
export type PersonKind = "staff" | "wide" | "admin";

export interface DirectoryPerson {
  id: number;
  name: string;
  email: string;
  /** Store numbers this person has a grant at. */
  stores: string[];
  /** Company-wide roles. */
  roles: string[];
  /** Every specialist role held anywhere (company-wide or at a store): not Store Manager, Screens User or super-admin. */
  specialistRoles: string[];
  kind: PersonKind;
}

/** Roles that belong to ONE store's team, so they don't make someone a specialist. */
const STORE_LEVEL_ROLES = new Set(["store manager", "screens user"]);
const ADMIN_ROLE = "super-admin";

export function isStoreLevelRole(name: string): boolean {
  return STORE_LEVEL_ROLES.has(name.trim().toLowerCase());
}

export function isAdminRole(name: string): boolean {
  return name.trim().toLowerCase() === ADMIN_ROLE;
}

function isSpecialistRole(name: string): boolean {
  return !isStoreLevelRole(name) && !isAdminRole(name);
}

function kindOf(globalRoles: string[]): PersonKind {
  if (globalRoles.some(isAdminRole)) return "admin";
  if (globalRoles.some(isSpecialistRole)) return "wide";
  return "staff";
}

export function normalizeUsers(raw: RawDirectoryUser[]): DirectoryPerson[] {
  const seen = new Set<number>();
  const out: DirectoryPerson[] = [];
  for (const user of raw) {
    const id = Number(user.id);
    if (!Number.isFinite(id) || seen.has(id)) continue;
    seen.add(id);

    const roles = (user.roles ?? []).map((r) => (r?.name ?? "").trim()).filter(Boolean);
    const stores = (user.stores ?? [])
      .map((s) => String(s?.store?.store_id ?? s?.store?.storeId ?? s?.store?.id ?? "").trim())
      .filter(Boolean);

    const atStores = (user.stores ?? []).flatMap((s) => (s?.roles ?? []).map((r) => (r?.name ?? "").trim()));
    const specialist = [...new Set([...roles, ...atStores].filter((r) => r && isSpecialistRole(r)))].sort();

    out.push({
      id,
      name: (user.name ?? "").trim() || `#${id}`,
      email: (user.email ?? "").trim(),
      stores: [...new Set(stores)],
      roles: [...new Set(roles)],
      specialistRoles: specialist,
      kind: kindOf(roles),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Store staff, by store number: how many people the store list will show. */
export function staffCountByStore(people: DirectoryPerson[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of people) {
    if (p.kind !== "staff") continue;
    for (const store of p.stores) counts.set(store, (counts.get(store) ?? 0) + 1);
  }
  return counts;
}

export function staffOfStore(people: DirectoryPerson[], storeNumber: string): DirectoryPerson[] {
  return people.filter((p) => p.kind === "staff" && p.stores.includes(storeNumber));
}

export function specialistsOf(people: DirectoryPerson[]): DirectoryPerson[] {
  return people.filter((p) => p.specialistRoles.length > 0);
}

/** The company-wide roles specialists hold, with how many people hold each. */
export function specialistRoles(people: DirectoryPerson[]): Array<{ name: string; people: number }> {
  const counts = new Map<string, number>();
  for (const p of specialistsOf(people)) {
    for (const role of p.specialistRoles) counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return [...counts.entries()].map(([name, n]) => ({ name, people: n })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Name or email contains the text (case-insensitive). An empty query matches everyone. */
export function matchesQuery(person: DirectoryPerson, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === "" || `${person.name} ${person.email}`.toLowerCase().includes(q);
}

export function toPicked(person: DirectoryPerson): PickedPerson {
  return { id: person.id, name: person.name, email: person.email };
}

/** Add every person in `list` that isn't picked yet (the "Select all" of what is shown). */
export function addAll(picked: PickedPerson[], list: DirectoryPerson[]): PickedPerson[] {
  const have = new Set(picked.map((p) => p.id));
  return [...picked, ...list.filter((p) => !have.has(p.id)).map(toPicked)];
}

/** Remove every person in `list` from the picks. */
export function removeAll(picked: PickedPerson[], list: DirectoryPerson[]): PickedPerson[] {
  const drop = new Set(list.map((p) => p.id));
  return picked.filter((p) => !drop.has(p.id));
}
