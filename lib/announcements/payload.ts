import {
  ANNOUNCEMENT_SETTING_KEYS,
  DEFAULT_ANNOUNCEMENT_SETTINGS,
  type Announcement,
  type AnnouncementAttachment,
  type AnnouncementMediaType,
  type AnnouncementMention,
  type AnnouncementSettings,
  type AttachmentInput,
  type CreateAnnouncementPayload,
  type UpdateAnnouncementPayload,
} from "@/types/announcement.types";
import {
  audienceCreateFields,
  audienceUpdateFields,
  type AudienceFormFields,
} from "./audience";
import { normalizeHex, pairRule } from "./colors";
import { presentMentions, sameMentionIds } from "./mentions";
import {
  buildPollCreate,
  buildPollUpdate,
  pollFormFromPoll,
  type PollFormState,
} from "./poll-form";
import {
  buildQuestionCreate,
  buildQuestionUpdate,
  questionFormFromQuestion,
  type QuestionFormState,
} from "./question-form";
import { htmlToText } from "./text";

/**
 * Turning the composer's form state into API payloads.
 *
 *  - Create sends everything that matters.
 *  - Update sends ONLY the keys that changed (`buildUpdatePayload`).
 *  - Dates are `<input type="datetime-local">` strings in the user's own time
 *    zone; the API gets ISO instants, or null for "no start" / "no end".
 *    (v1 built its default with `toISOString().slice(0, 16)`, which is UTC
 *    shown in a LOCAL input, so every new announcement started hours off.)
 */

/* ────────────────────────────────────────────────────────────────────────── */
/*  Dates                                                                     */
/* ────────────────────────────────────────────────────────────────────────── */

const pad = (n: number) => String(n).padStart(2, "0");

/** The value a datetime-local input wants, for an instant, in LOCAL time. */
export function toLocalInputValue(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

/** "Now" (plus an offset) as a datetime-local value, in local time. */
export function nowLocalInput(offsetMinutes = 0): string {
  return toLocalInputValue(new Date(Date.now() + offsetMinutes * 60_000));
}

/**
 * A datetime-local value (local time) to an ISO instant, or null when empty or
 * invalid. "YYYY-MM-DDTHH:mm" with no offset is parsed as LOCAL time.
 */
export function localInputToIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Floor an instant to its minute, so a field the user didn't touch compares equal. */
function minuteOf(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.floor(t / 60_000);
}

/** ends_at must be on or after starts_at. Open-ended windows are always valid. */
export function isWindowValid(startsAt: string | null, endsAt: string | null): boolean {
  const s = minuteOf(startsAt);
  const e = minuteOf(endsAt);
  return s === null || e === null || e >= s;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Body                                                                      */
/* ────────────────────────────────────────────────────────────────────────── */

/**
 * True when an editor body has no text: "", "<p></p>", "<p><br></p>",
 * "<p>&nbsp;</p>". Pure string work, so it runs anywhere.
 */
export function isBodyEmpty(html: string | null | undefined): boolean {
  if (!html) return true;
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, "");
  if (text.length > 0) return false;
  // A horizontal rule alone is still content.
  return !/<hr[\s/>]/i.test(html);
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Form state                                                                */
/* ────────────────────────────────────────────────────────────────────────── */

/**
 * Media currently attached in the composer.
 *
 *  - `existing`: already on the announcement (edit mode). The server never
 *    reveals its `media_path`, so an unchanged attachment sends nothing.
 *  - `new`: just uploaded, or a picked GIF. `path` is what the API wants.
 */
export type FormMedia =
  | { source: "existing"; url: string; type: AnnouncementMediaType; posterUrl?: string | null }
  | {
      source: "new";
      path: string;
      /** Preview URL: the upload's `media_url`, or the picked GIF's url. */
      url: string;
      type: AnnouncementMediaType;
      width?: number | null;
      height?: number | null;
      durationSeconds?: number | null;
      /** A video's cover photo: the uploaded picture's path, and its preview url. */
      posterPath?: string | null;
      posterUrl?: string | null;
    };

/**
 * A file attached in the composer, in display order.
 *
 *  - `existing`: already on the announcement; sent back as `{ id, download_required }`.
 *  - `new`: just uploaded; `path` is what the API wants, `url` is the preview link.
 */
export type FormAttachment =
  | {
      source: "existing";
      id: number;
      name: string;
      mimeType: string;
      sizeBytes: number;
      url: string;
      downloadRequired: boolean;
    }
  | {
      source: "new";
      path: string;
      name: string;
      mimeType: string;
      sizeBytes: number;
      url: string;
      downloadRequired: boolean;
    };

/** A stable React key for a form attachment. */
export function attachmentKey(a: FormAttachment): string {
  return a.source === "existing" ? `e${a.id}` : `n${a.path}`;
}

/** The form's files as the display list draws them (a new file gets a negative, throwaway id). */
export function displayAttachments(list: readonly FormAttachment[]): AnnouncementAttachment[] {
  return list.map((a, index) => ({
    id: a.source === "existing" ? a.id : -(index + 1),
    name: a.name,
    mime_type: a.mimeType,
    size_bytes: a.sizeBytes,
    download_required: a.downloadRequired,
    url: a.url,
  }));
}

function attachmentInputs(list: readonly FormAttachment[]): AttachmentInput[] {
  return list.map((a) =>
    a.source === "existing"
      ? { id: a.id, download_required: a.downloadRequired }
      : { path: a.path, name: a.name, download_required: a.downloadRequired },
  );
}

/** Same files, same order, same "must download" flags. A new upload is always a change. */
function sameAttachments(
  original: readonly AnnouncementAttachment[],
  list: readonly FormAttachment[],
): boolean {
  return (
    original.length === list.length &&
    list.every((a, i) => {
      const o = original[i];
      return a.source === "existing" && a.id === o.id && a.downloadRequired === o.download_required;
    })
  );
}

export interface AnnouncementFormState extends AudienceFormFields {
  type: string;
  title: string;
  /** HTML from the editor. */
  body: string;
  version: string;
  isActive: boolean;
  isPinned: boolean;
  /** datetime-local value, or "" = start now (null). */
  startsAt: string;
  /** datetime-local value, or "" = no end date (null). */
  endsAt: string;
  media: FormMedia | null;
  /** "" or a hex colour. */
  colorStart: string;
  /** "" or a hex colour. Meaningful only with a start colour. */
  colorEnd: string;
  /** The optional button: "" = none. Both or neither (see `actionProblem`). */
  actionLabel: string;
  actionUrl: string;
  settings: AnnouncementSettings;
  /** Attached files, in display order. */
  attachments: FormAttachment[];
  /** null = no poll. */
  poll: PollFormState | null;
  /** null = no question (always required of the reader when there is one). */
  question: QuestionFormState | null;
  /**
   * People picked with @ in the body (the editor adds them). Only the ones
   * whose `@Name` is still in the text are sent.
   */
  mentions: AnnouncementMention[];
}

/** A blank form. A new announcement starts now and runs until it is switched off. */
export function emptyFormState(): AnnouncementFormState {
  return {
    type: "general",
    title: "",
    body: "",
    version: "",
    isActive: true,
    isPinned: false,
    startsAt: "",
    endsAt: "",
    media: null,
    colorStart: "",
    colorEnd: "",
    actionLabel: "",
    actionUrl: "",
    // "Must be read before Got it" starts OFF on a new post (user-requested 2026-12-24).
    // The shared default stays `true`: that is what a post with NO stored value means,
    // so older posts keep their reading rules.
    settings: { ...DEFAULT_ANNOUNCEMENT_SETTINGS, require_reading: false },
    attachments: [],
    poll: null,
    question: null,
    mentions: [],
    audience: "everyone",
    recipients: [],
    recipientsSaved: null,
    roles: [],
    storeIds: [],
    // "Include me" starts UNTICKED (user-requested 2026-12-29): the author is not one of the
    // recipients unless they tick it. The server's own default (a field left out = true) is
    // unchanged, so the choice is always SENT on create, for every audience (`audienceCreateFields`).
    includeAuthor: false,
  };
}

/** Someone already voted: the options are frozen (the server 422s a change). */
export function isPollLocked(original: Announcement | null): boolean {
  return (original?.poll?.total_voters ?? 0) > 0;
}

/** The people mentioned in the body as it stands now. */
export function bodyMentions(form: AnnouncementFormState): AnnouncementMention[] {
  return presentMentions(htmlToText(form.body), form.mentions);
}

/** The form for editing an existing announcement. */
export function formStateFromAnnouncement(a: Announcement): AnnouncementFormState {
  return {
    type: a.type || "general",
    title: a.title,
    body: a.body,
    version: a.version ?? "",
    isActive: a.is_active,
    isPinned: a.is_pinned,
    startsAt: toLocalInputValue(a.starts_at),
    endsAt: toLocalInputValue(a.ends_at),
    media:
      a.media_url && a.media_type
        ? { source: "existing", url: a.media_url, type: a.media_type, posterUrl: a.media_poster_url ?? null }
        : null,
    colorStart: normalizeHex(a.color_start) ?? "",
    colorEnd: normalizeHex(a.color_end) ?? "",
    actionLabel: a.action_label ?? "",
    actionUrl: a.action_url ?? "",
    settings: { ...a.settings },
    attachments: a.attachments.map((f) => ({
      source: "existing" as const,
      id: f.id,
      name: f.name,
      mimeType: f.mime_type,
      sizeBytes: f.size_bytes,
      url: f.url,
      downloadRequired: f.download_required,
    })),
    poll: a.poll ? pollFormFromPoll(a.poll) : null,
    question: a.question ? questionFormFromQuestion(a.question) : null,
    mentions: a.mentions.map((m) => ({ ...m })),
    // The names of a "specific people" post are not in the announcement: the composer
    // loads them from /recipients and fills these two in.
    audience: a.audience,
    recipients: [],
    recipientsSaved: null,
    // A "roles" post carries its roles and stores in the announcement itself: no extra load.
    roles: a.audience_roles ?? [],
    storeIds: a.audience_store_ids ?? [],
    // What the post saved (every audience has the switch now); a server that does not send it yet reads as true.
    includeAuthor: a.include_author,
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Payloads                                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

/** The colours as they should be sent: end only ever travels with a start. */
function colorsOf(form: AnnouncementFormState): { start: string | null; end: string | null } {
  const start = normalizeHex(form.colorStart);
  const end = normalizeHex(form.colorEnd);
  if (pairRule(start, end) === "endNeedsStart") return { start: null, end: null };
  return { start, end: start ? end : null };
}

/** The button as it should be sent: trimmed, null when empty. */
function actionOf(form: AnnouncementFormState): { label: string | null; url: string | null } {
  return { label: form.actionLabel.trim() || null, url: form.actionUrl.trim() || null };
}

type MediaFields = Pick<
  CreateAnnouncementPayload,
  "media_path" | "media_type" | "media_width" | "media_height" | "media_duration_seconds" | "media_poster_path"
>;

function newMediaFields(media: Extract<FormMedia, { source: "new" }>): MediaFields {
  const fields: MediaFields = {
    media_path: media.path,
    media_type: media.type,
  };
  // Dimensions and duration are for video only. Always sent for a new video (null
  // when unknown): on an edit the backend keeps the old values for a missing key,
  // which would give the new video the replaced one's size and length.
  if (media.type === "video") {
    fields.media_width = media.width ?? null;
    fields.media_height = media.height ?? null;
    fields.media_duration_seconds = media.durationSeconds ?? null;
    fields.media_poster_path = media.posterPath ?? null;
  }
  return fields;
}

export function buildCreatePayload(form: AnnouncementFormState): CreateAnnouncementPayload {
  const { start, end } = colorsOf(form);
  const version = form.version.trim();

  const payload: CreateAnnouncementPayload = {
    type: form.type || "general",
    title: form.title.trim(),
    body: form.body,
    is_active: form.isActive,
    is_pinned: form.isPinned,
    starts_at: localInputToIso(form.startsAt),
    ends_at: localInputToIso(form.endsAt),
  };
  if (version) payload.version = version;
  if (start) payload.color_start = start;
  if (end) payload.color_end = end;
  const action = actionOf(form);
  if (action.label && action.url) {
    payload.action_label = action.label;
    payload.action_url = action.url;
  }
  if (form.media?.source === "new") Object.assign(payload, newMediaFields(form.media));
  payload.settings = { ...form.settings };
  if (form.attachments.length) payload.attachments = attachmentInputs(form.attachments);
  if (form.poll) payload.poll = buildPollCreate(form.poll);
  if (form.question) payload.question = buildQuestionCreate(form.question);
  Object.assign(payload, audienceCreateFields(form));
  const mentions = bodyMentions(form);
  if (mentions.length) payload.mention_user_ids = mentions.map((m) => m.id);
  return payload;
}

/**
 * The keys that changed between `original` and `form`, and only those. An
 * empty object means there is nothing to save.
 *
 * Clearing media or a colour sends an explicit `null`. Whether the backend
 * accepts null there is open question 3 in docs/ANNOUNCEMENTS.md.
 */
export function buildUpdatePayload(
  original: Announcement,
  form: AnnouncementFormState,
): UpdateAnnouncementPayload {
  const payload: UpdateAnnouncementPayload = {};

  const title = form.title.trim();
  if (title !== original.title) payload.title = title;
  if (form.body !== original.body) payload.body = form.body;

  const type = form.type || "general";
  if (type !== (original.type || "general")) payload.type = type;

  const version = form.version.trim();
  if (version !== (original.version ?? "")) payload.version = version || null;

  if (form.isActive !== original.is_active) payload.is_active = form.isActive;
  if (form.isPinned !== original.is_pinned) payload.is_pinned = form.isPinned;

  const startsAt = localInputToIso(form.startsAt);
  if (minuteOf(startsAt) !== minuteOf(original.starts_at)) payload.starts_at = startsAt;
  const endsAt = localInputToIso(form.endsAt);
  if (minuteOf(endsAt) !== minuteOf(original.ends_at)) payload.ends_at = endsAt;

  const { start, end } = colorsOf(form);
  const originalStart = normalizeHex(original.color_start);
  const originalEnd = normalizeHex(original.color_end);
  if (start !== originalStart) payload.color_start = start;
  if (end !== originalEnd) payload.color_end = end;

  // The button travels as a pair: both set, or both cleared.
  const action = actionOf(form);
  const hasAction = action.label !== null && action.url !== null;
  const nextLabel = hasAction ? action.label : null;
  const nextUrl = hasAction ? action.url : null;
  if (nextLabel !== (original.action_label ?? null) || nextUrl !== (original.action_url ?? null)) {
    payload.action_label = nextLabel;
    payload.action_url = nextUrl;
  }

  if (form.media === null) {
    if (original.media_url) {
      payload.media_path = null;
      payload.media_type = null;
    }
  } else if (form.media.source === "new") {
    Object.assign(payload, newMediaFields(form.media));
  }
  // form.media.source === "existing": untouched, send nothing.

  // Settings: only the keys that changed (the others keep their value).
  const settings: Partial<AnnouncementSettings> = {};
  for (const key of ANNOUNCEMENT_SETTING_KEYS) {
    if (form.settings[key] !== original.settings[key]) settings[key] = form.settings[key];
  }
  if (Object.keys(settings).length) payload.settings = settings;

  // Files: the complete list whenever anything about them changed (left out = unchanged).
  if (!sameAttachments(original.attachments, form.attachments)) {
    payload.attachments = attachmentInputs(form.attachments);
  }

  const poll = buildPollUpdate(original.poll, form.poll, isPollLocked(original));
  if (poll !== undefined) payload.poll = poll;

  const question = buildQuestionUpdate(original.question, form.question);
  if (question !== undefined) payload.question = question;

  Object.assign(payload, audienceUpdateFields(original, form));

  // Mentions: the FULL list, and only when the set changed (leaving it out
  // keeps them). Untouched body + untouched picks = send nothing, even if the
  // stored text doesn't spell every `@Name` exactly.
  if (form.body !== original.body || !sameMentionIds(form.mentions, original.mentions)) {
    const mentions = bodyMentions(form);
    if (!sameMentionIds(mentions, original.mentions)) {
      payload.mention_user_ids = mentions.map((m) => m.id);
    }
  }

  return payload;
}

export function isEmptyPayload(payload: object): boolean {
  return Object.keys(payload).length === 0;
}
