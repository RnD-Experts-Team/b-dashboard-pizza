import type {
  Announcement,
  AnnouncementAudience,
  AnnouncementMention,
  CreateAnnouncementPayload,
} from "@/types/announcement.types";

/**
 * Who may see a post: everyone (the default), specific people, or everyone who
 * holds some roles (optionally only in some stores).
 *
 * Pure logic, no React. The rules come from the backend guides
 * `FRONTEND_AUDIENCE_AUTHOR_BELL_PUSH.md` (section 1) and `FRONTEND_ROLE_AUDIENCE.md`:
 *  - the AUTHOR is added by the server — never put them in the list;
 *  - `recipient_user_ids` is always the FULL list on an edit (people missing from
 *    it lose access), so it is never sent unless the real list is known;
 *  - "roles": 1–20 role names (required) and store codes (optional, none = all
 *    stores); the server follows the roles live, so there is no list of people to
 *    keep on the client — the form is filled from `audience_roles` /
 *    `audience_store_ids` and only what changed is sent;
 *  - a Courses post (`audience_locked`) cannot change its audience: send nothing;
 *  - 1–500 people, no repeats, "users" with nobody picked is a 422; "roles" with no
 *    role is a 422.
 */

export const RECIPIENTS_MAX = 500;
/** One page of `GET /announcements/{id}/recipients`. */
export const RECIPIENTS_PAGE_SIZE = 50;
/** `recipient_roles` takes 1–20 names. */
export const ROLES_MAX = 20;

/** The part of the form state this file reads and writes. */
export interface AudienceFormFields {
  audience: AnnouncementAudience;
  /** The people picked, the author NOT among them. */
  recipients: AnnouncementMention[];
  /**
   * Edit only: the ids the server held when their names were loaded. `null` =
   * not known (still loading, failed, or the post was for everyone) — then a
   * list is never sent as "unchanged", because a partial list would take access
   * away from people we never saw.
   */
  recipientsSaved: number[] | null;
  /** The role names ticked ("By role"). */
  roles: string[];
  /** The store codes ticked ("By role", optional): none = all stores. */
  storeIds: string[];
  /** "Include me" (every audience but a Courses post): false = the author is not one of the recipients. */
  includeAuthor: boolean;
}

/** What the helpers below read: the older callers only know people. */
type AudienceDraft = Pick<AudienceFormFields, "audience"> &
  Partial<Pick<AudienceFormFields, "recipients" | "roles" | "storeIds" | "includeAuthor">>;

/** What an edit compares against: the stored post. The role keys are null / missing on other kinds. */
type StoredAudience = Pick<Announcement, "audience" | "audience_locked"> &
  Partial<Pick<Announcement, "audience_roles" | "audience_store_ids" | "include_author">>;

export type AudienceProblem = "empty" | "tooMany" | "noRoles" | "tooManyRoles";

/** What stops the audience from being saved, or null. "Everyone" has no rules. */
export function audienceProblem(form: AudienceDraft): AudienceProblem | null {
  if (form.audience === "users") {
    const count = form.recipients?.length ?? 0;
    if (count === 0) return "empty";
    if (count > RECIPIENTS_MAX) return "tooMany";
    return null;
  }
  if (form.audience === "roles") {
    const count = cleanNames(form.roles ?? []).length;
    if (count === 0) return "noRoles";
    if (count > ROLES_MAX) return "tooManyRoles";
  }
  return null;
}

/** The same people, whatever the order. */
export function sameIdSet(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((id) => set.has(id));
}

/** The same names, whatever the order (and ignoring repeats). */
export function sameNameSet(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...right].every((name) => left.has(name));
}

/** The list without the author and without repeats, in the order given. */
export function cleanRecipients(
  list: readonly AnnouncementMention[],
  authorId: number | null | undefined,
): AnnouncementMention[] {
  const seen = new Set<number>();
  const out: AnnouncementMention[] = [];
  for (const person of list) {
    if (person.id === authorId || seen.has(person.id)) continue;
    seen.add(person.id);
    out.push({ id: person.id, name: person.name });
  }
  return out;
}

/** Add one person. The same list comes back when they are the author, already in, or the list is full. */
export function addRecipient(
  list: readonly AnnouncementMention[],
  person: AnnouncementMention,
  authorId: number | null | undefined,
): AnnouncementMention[] {
  if (person.id === authorId) return list as AnnouncementMention[];
  if (list.some((p) => p.id === person.id)) return list as AnnouncementMention[];
  if (list.length >= RECIPIENTS_MAX) return list as AnnouncementMention[];
  return [...list, { id: person.id, name: person.name }];
}

export function removeRecipient(
  list: readonly AnnouncementMention[],
  id: number,
): AnnouncementMention[] {
  return list.filter((p) => p.id !== id);
}

/** Names A–Z the way the server lists them, for chips. */
export function sortRecipients(list: readonly AnnouncementMention[]): AnnouncementMention[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Roles and stores                                                          */
/* ────────────────────────────────────────────────────────────────────────── */

/** Trimmed, no empty entries, no repeats, in the order given (the server rejects a repeated role). */
export function cleanNames(list: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const name = raw.trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/**
 * Tick or untick one name. Ticking a new role beyond `max` returns the same list (the
 * picker also disables those rows, this is the second line of defence). Stores have no limit.
 */
export function toggleName(list: readonly string[], name: string, max = Number.POSITIVE_INFINITY): string[] {
  if (list.includes(name)) return list.filter((n) => n !== name);
  if (list.length >= max) return list as string[];
  return [...list, name];
}

/** Role / store rows A–Z the way the server lists them, for pickers that merge in extra rows. */
export function compareNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  What travels                                                              */
/* ────────────────────────────────────────────────────────────────────────── */

type AudienceFields = Pick<
  CreateAnnouncementPayload,
  "audience" | "recipient_user_ids" | "recipient_roles" | "recipient_store_ids" | "include_author"
>;

/**
 * Create: the "Include me" choice travels EXPLICITLY, true or false, for every audience
 * (backend update 2026-12-29 "Include me on Everyone posts too"; the server's own default is
 * true). A caller that never heard of the switch (no `includeAuthor`) sends nothing about it.
 */
function authorChoice(form: AudienceDraft): Pick<AudienceFields, "include_author"> {
  return typeof form.includeAuthor === "boolean" ? { include_author: form.includeAuthor } : {};
}

/** Create: "everyone" is the server's default audience, so no audience keys travel for it. */
export function audienceCreateFields(form: AudienceDraft): AudienceFields {
  if (form.audience === "users") {
    return {
      audience: "users",
      recipient_user_ids: (form.recipients ?? []).map((p) => p.id),
      ...authorChoice(form),
    };
  }
  if (form.audience === "roles") {
    const stores = cleanNames(form.storeIds ?? []);
    return {
      audience: "roles",
      recipient_roles: cleanNames(form.roles ?? []),
      // Missing = all stores, so nothing is sent when none is ticked.
      ...(stores.length > 0 ? { recipient_store_ids: stores } : {}),
      ...authorChoice(form),
    };
  }
  return authorChoice(form);
}

/**
 * Update: the audience keys that changed, and only those.
 *
 * | before → now            | sent                                                       |
 * | locked                  | nothing                                                    |
 * | same kind, same values  | nothing                                                    |
 * | any → everyone          | `audience: "everyone"`                                     |
 * | other → users           | `audience: "users"` + the full list                        |
 * | users → users, changed  | the full list (only when it was loaded)                    |
 * | other → roles           | `audience: "roles"` + the roles (+ the stores when ticked) |
 * | roles → roles           | `recipient_roles` and/or `recipient_store_ids`, each only  |
 * |                         | when its set changed (`[]` stores = back to all stores)    |
 *
 * On top of that, a post whose "Include me" switch differs from the stored `include_author`
 * also sends it, whatever its audience (an Everyone post too, since the 2026-12-29 backend
 * update), alone when nothing else changed. Left as it is, nothing is sent: a key left out on
 * an edit means "no change", and an edit that changes nothing stays an empty payload.
 */
export function audienceUpdateFields(original: StoredAudience, form: AudienceFormFields): AudienceFields {
  if (original.audience_locked) return {};
  const fields = listUpdateFields(original, form);
  if (form.includeAuthor !== (original.include_author ?? true)) {
    fields.include_author = form.includeAuthor;
  }
  return fields;
}

/** Everything but the "include me" switch: see the table above. */
function listUpdateFields(original: StoredAudience, form: AudienceFormFields): AudienceFields {
  if (original.audience_locked) return {};

  if (form.audience === "everyone") {
    return original.audience === "everyone" ? {} : { audience: "everyone" };
  }

  if (form.audience === "roles") {
    const roles = cleanNames(form.roles);
    const stores = cleanNames(form.storeIds);
    if (original.audience !== "roles") {
      return {
        audience: "roles",
        recipient_roles: roles,
        ...(stores.length > 0 ? { recipient_store_ids: stores } : {}),
      };
    }
    const out: AudienceFields = {};
    if (!sameNameSet(roles, original.audience_roles ?? [])) out.recipient_roles = roles;
    if (!sameNameSet(stores, original.audience_store_ids ?? [])) out.recipient_store_ids = stores;
    return out;
  }

  const ids = form.recipients.map((p) => p.id);
  if (original.audience !== "users") return { audience: "users", recipient_user_ids: ids };
  if (form.recipientsSaved === null) return {};
  return sameIdSet(ids, form.recipientsSaved) ? {} : { recipient_user_ids: ids };
}
