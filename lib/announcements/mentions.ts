import type { AnnouncementMention } from "@/types/announcement.types";

/**
 * @mentions as plain text: the server never parses the body. The picker puts
 * `@Name` into the text and remembers the id beside it; before sending, only
 * the ids whose `@Name` is still in the text are kept. Shown back by matching
 * `@Name` for each entry of the post's / comment's `mentions`.
 */

/** Server limit per request. */
export const MENTION_MAX = 10;
/** Characters typed after `@` before we stop treating it as a search. */
const QUERY_MAX = 40;

/** A letter or digit in any script: what a name can't continue with. */
const NAME_CHAR = /[\p{L}\p{N}_]/u;

/**
 * The `@query` the caret is in, or null. The `@` must start a word (start of
 * text, or after a space / punctuation) and the query has no spaces: the
 * search matches anywhere in the name, so "@ahm" already finds "Ahmad Ali".
 */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  const query = before.slice(at + 1);
  if (query.length > QUERY_MAX || /[\s@]/.test(query)) return null;
  const prev = at > 0 ? before[at - 1] : "";
  if (prev && NAME_CHAR.test(prev)) return null; // e.g. an email address
  return { start: at, query };
}

/** Replace `@query` (from `start` to the caret) with `@Name ` and give the new caret. */
export function insertMention(
  text: string,
  start: number,
  caret: number,
  name: string,
): { text: string; caret: number } {
  const insert = `@${name} `;
  const after = text.slice(caret).replace(/^ /, "");
  return { text: text.slice(0, start) + insert + after, caret: start + insert.length };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentionPattern(name: string, flags = "u"): RegExp {
  // Not followed by more name, so "@Ahmad" doesn't match inside "@Ahmadi".
  return new RegExp(`@${escapeRegExp(name)}(?![\\p{L}\\p{N}_])`, flags);
}

/** Is `@Name` (a whole name) somewhere in the text? */
export function textMentions(text: string, name: string): boolean {
  return mentionPattern(name).test(text);
}

/**
 * The picked people whose `@Name` is still in the text: deduped by id, at most
 * MENTION_MAX. The text is plain text (strip HTML first).
 */
export function presentMentions(
  text: string,
  picked: readonly AnnouncementMention[],
): AnnouncementMention[] {
  const out: AnnouncementMention[] = [];
  const ids = new Set<number>();
  for (const m of picked) {
    if (ids.has(m.id) || !m.name || !textMentions(text, m.name)) continue;
    ids.add(m.id);
    out.push(m);
    if (out.length === MENTION_MAX) break;
  }
  return out;
}

/** Add someone to the picked list (no duplicates by id). */
export function addMention(
  picked: readonly AnnouncementMention[],
  mention: AnnouncementMention,
): AnnouncementMention[] {
  return picked.some((m) => m.id === mention.id) ? [...picked] : [...picked, mention];
}

export function sameMentionIds(
  a: readonly { id: number }[],
  b: readonly { id: number }[],
): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a.map((m) => m.id));
  return b.every((m) => set.has(m.id));
}

export type MentionPart = string | { mention: AnnouncementMention; text: string };

/**
 * Split text into plain parts and `@Name` parts, longest names first so
 * "@Ahmad Ali" wins over "@Ahmad". Any `@word` that is not in `mentions` stays text.
 */
export function splitMentions(text: string, mentions: readonly AnnouncementMention[]): MentionPart[] {
  const names = [...mentions].filter((m) => m.name).sort((a, b) => b.name.length - a.name.length);
  if (!text || names.length === 0) return [text];
  const pattern = new RegExp(
    names.map((m) => `@${escapeRegExp(m.name)}(?![\\p{L}\\p{N}_])`).join("|"),
    "gu",
  );
  const parts: MentionPart[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    const found = names.find((m) => `@${m.name}` === match[0]);
    if (!found) continue;
    if (index > last) parts.push(text.slice(last, index));
    parts.push({ mention: found, text: match[0] });
    last = index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
