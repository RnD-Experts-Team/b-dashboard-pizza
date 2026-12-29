import { accentOf } from "@/lib/announcements/colors";
import { fieldError, type AnnouncementError } from "@/lib/announcements/errors";
import {
  bodyMentions,
  displayAttachments,
  localInputToIso,
  type AnnouncementFormState,
  type FormMedia,
} from "@/lib/announcements/payload";
import { pollMaxChoices, pollMinChoices } from "@/lib/announcements/poll-form";
import type { Announcement, AnnouncementPoll, AnnouncementQuestion } from "@/types/announcement.types";
import type { MediaFieldValue } from "../editor/media-field";
import type { AnnouncementPostData } from "../feed/announcement-post";

/**
 * Pure helpers for the composer: which form field a backend field belongs to,
 * the first field with a problem, converting the media between the form's shape
 * and the media field's, and the draft the live preview draws.
 */

export const TITLE_MAX = 255;
export const VERSION_MAX = 50;

/** The places in the form an error can be shown, in the order they appear on screen. */
export type ComposerField =
  | "title"
  | "body"
  | "audience"
  | "media"
  | "attachments"
  | "poll"
  | "question"
  | "color"
  | "action"
  | "type"
  | "starts_at"
  | "ends_at"
  | "version"
  | "settings";

export const FIELD_ORDER: readonly ComposerField[] = [
  "title",
  "body",
  "audience",
  "media",
  "attachments",
  "poll",
  "question",
  "action",
  "color",
  "type",
  "starts_at",
  "ends_at",
  "version",
  "settings",
];

/**
 * Server keys that come with a suffix (`poll.options.0`, `settings.likes_enabled`,
 * `mention_user_ids.2`) belong to one form field by their first segment.
 */
const PREFIX_TO_UI: Readonly<Record<string, ComposerField>> = {
  poll: "poll",
  question: "question",
  settings: "settings",
  attachments: "attachments",
  // Mentions live in the body text.
  mention_user_ids: "body",
  // `recipient_user_ids.3` (the same person twice) belongs to the audience picker.
  recipient_user_ids: "audience",
  // `recipient_roles.1` (the same role twice) and the stores likewise.
  recipient_roles: "audience",
  recipient_store_ids: "audience",
};

/** The form field a server field name belongs to, or null when the form has no place for it. */
export function uiFieldOf(serverName: string): ComposerField | null {
  if (serverName in SERVER_FIELD_TO_UI) return SERVER_FIELD_TO_UI[serverName];
  const head = serverName.split(".")[0];
  return PREFIX_TO_UI[head] ?? null;
}

/** The backend's field names, mapped to the form field that shows them. */
export const SERVER_FIELD_TO_UI: Readonly<Record<string, ComposerField>> = {
  title: "title",
  body: "body",
  audience: "audience",
  recipient_user_ids: "audience",
  recipient_roles: "audience",
  recipient_store_ids: "audience",
  include_author: "audience",
  media_path: "media",
  media_type: "media",
  media_width: "media",
  media_height: "media",
  media_duration_seconds: "media",
  color_start: "color",
  color_end: "color",
  action_label: "action",
  action_url: "action",
  type: "type",
  starts_at: "starts_at",
  ends_at: "ends_at",
  version: "version",
};

/** The server field names behind each form field (what to read errors from). */
export const UI_TO_SERVER_FIELDS: Readonly<Record<ComposerField, readonly string[]>> = {
  title: ["title"],
  body: ["body"],
  audience: ["audience", "recipient_user_ids", "recipient_roles", "recipient_store_ids", "include_author"],
  media: ["media_path", "media_type", "media_width", "media_height", "media_duration_seconds"],
  color: ["color_start", "color_end"],
  action: ["action_label", "action_url"],
  type: ["type"],
  starts_at: ["starts_at"],
  ends_at: ["ends_at"],
  version: ["version"],
  // Prefix fields: every key that starts with these is read (see messageForField).
  attachments: ["attachments"],
  poll: ["poll"],
  question: ["question"],
  settings: ["settings"],
};

/** Which form fields an edit touches (a change clears the errors that were shown on them). */
export function fieldsTouchedBy(patch: Partial<AnnouncementFormState>): ComposerField[] {
  const touched: ComposerField[] = [];
  if ("title" in patch) touched.push("title");
  if ("body" in patch || "mentions" in patch) touched.push("body");
  if (
    "audience" in patch ||
    "recipients" in patch ||
    "roles" in patch ||
    "storeIds" in patch ||
    "includeAuthor" in patch
  ) {
    touched.push("audience");
  }
  if ("media" in patch) touched.push("media");
  if ("attachments" in patch) touched.push("attachments");
  if ("poll" in patch) touched.push("poll");
  if ("question" in patch) touched.push("question");
  if ("colorStart" in patch || "colorEnd" in patch) touched.push("color");
  if ("actionLabel" in patch || "actionUrl" in patch) touched.push("action");
  if ("type" in patch) touched.push("type");
  if ("startsAt" in patch) touched.push("starts_at");
  if ("endsAt" in patch) touched.push("ends_at");
  if ("version" in patch) touched.push("version");
  if ("settings" in patch) touched.push("settings");
  return touched;
}

/** The first form field (screen order) that a set of backend field names points at. */
export function firstErrorField(serverFields: Iterable<string>): ComposerField | null {
  const present = new Set<ComposerField>();
  for (const name of serverFields) {
    const ui = uiFieldOf(name);
    if (ui) present.add(ui);
  }
  return FIELD_ORDER.find((field) => present.has(field)) ?? null;
}

/** Backend fields the form has no place for (they are listed in the footer alert). */
export function unplacedFields(error: AnnouncementError | null): string[] {
  if (!error) return [];
  return Object.keys(error.fieldErrors).filter((name) => uiFieldOf(name) === null);
}

/** The first message of a form field, from a server error (suffixed keys included). */
export function messageForField(
  error: AnnouncementError | null,
  field: ComposerField,
): string | null {
  if (!error) return null;
  const names = Object.keys(error.fieldErrors).filter((name) => uiFieldOf(name) === field);
  return fieldError(error, ...UI_TO_SERVER_FIELDS[field], ...names);
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Media                                                                     */
/* ────────────────────────────────────────────────────────────────────────── */

/** The form's media as the media field wants it. `existing` has no path: the server never reveals it. */
export function formMediaToField(
  media: FormMedia | null,
  original: Announcement | null,
): MediaFieldValue | null {
  if (!media) return null;
  if (media.source === "existing") {
    return {
      media_path: "",
      media_type: media.type,
      media_url: media.url,
      media_width: original?.media_width ?? null,
      media_height: original?.media_height ?? null,
      media_duration_seconds: original?.media_duration_seconds ?? null,
      media_poster_url: media.posterUrl ?? null,
    };
  }
  return {
    media_path: media.path,
    media_type: media.type,
    media_url: media.url,
    media_width: media.width ?? null,
    media_height: media.height ?? null,
    media_duration_seconds: media.durationSeconds ?? null,
    media_poster_path: media.posterPath ?? null,
    media_poster_url: media.posterUrl ?? null,
  };
}

/** What the media field hands back (a finished upload or a picked GIF) as form media. */
export function fieldToFormMedia(value: MediaFieldValue): FormMedia {
  return {
    source: "new",
    path: value.media_path,
    url: value.media_url ?? value.media_path,
    type: value.media_type,
    width: value.media_width,
    height: value.media_height,
    durationSeconds: value.media_duration_seconds,
    posterPath: value.media_poster_path ?? null,
    posterUrl: value.media_poster_url ?? null,
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  The live preview's draft                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

export interface DraftLabels {
  /** Shown while the title is still empty. */
  untitled: string;
  /** Shown while the message is still empty. */
  emptyBody: string;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * The form as the feed post draws it. Nothing here goes to the server: the id
 * is 0, the "seen" and like fields are absent, and the date the post was
 * created is `createdAt` (kept steady so the "5m ago" text does not flicker).
 */
export function buildDraftPost(
  form: AnnouncementFormState,
  original: Announcement | null,
  createdAt: string,
  labels: DraftLabels,
  bodyIsEmpty: boolean,
): AnnouncementPostData {
  const media = form.media;
  const existingVideo = media?.source === "existing" ? original : null;
  const accent = accentOf({
    color_start: form.colorStart || null,
    color_end: form.colorEnd || null,
  });

  return {
    id: 0,
    type: form.type || "general",
    title: form.title.trim() || labels.untitled,
    body: bodyIsEmpty ? `<p>${escapeHtml(labels.emptyBody)}</p>` : form.body,
    is_pinned: form.isPinned,
    starts_at: localInputToIso(form.startsAt),
    ends_at: localInputToIso(form.endsAt),
    media_url: media?.url ?? null,
    media_poster_url: media?.posterUrl ?? null,
    media_type: media?.type ?? null,
    media_width: media?.source === "new" ? (media.width ?? null) : (existingVideo?.media_width ?? null),
    media_height: media?.source === "new" ? (media.height ?? null) : (existingVideo?.media_height ?? null),
    media_duration_seconds:
      media?.source === "new"
        ? (media.durationSeconds ?? null)
        : (existingVideo?.media_duration_seconds ?? null),
    color_start: accent.start,
    color_end: accent.end,
    action_label: form.actionLabel.trim() || null,
    action_url: form.actionUrl.trim() || null,
    targeted: original?.targeted ?? false,
    // For the "Not in your feed" badge: only the preview ever draws it.
    audience: form.audience,
    audience_locked: original?.audience_locked ?? false,
    include_author: form.includeAuthor,
    created_at: original?.created_at ?? createdAt,
    likes_count: original?.likes_count,
    liked_by_me: original?.liked_by_me,
    settings: { ...form.settings },
    poll: draftPoll(form, original),
    question: draftQuestion(form, original),
    mentions: bodyMentions(form),
    attachments: displayAttachments(form.attachments),
  };
}

/** The question as the preview draws it: not answered, nothing sendable. */
function draftQuestion(
  form: AnnouncementFormState,
  original: Announcement | null,
): AnnouncementQuestion | null {
  const question = form.question;
  if (!question) return null;
  return {
    id: original?.question?.id ?? 0,
    text: question.text.trim(),
    required: question.required,
    my_answer: null,
    answered_at: null,
  };
}

/** The poll as the preview draws it: never voted, results hidden, nothing clickable. */
function draftPoll(form: AnnouncementFormState, original: Announcement | null): AnnouncementPoll | null {
  const poll = form.poll;
  if (!poll) return null;
  const max = pollMaxChoices(poll);
  const closesAt = localInputToIso(poll.closesAt);
  return {
    id: original?.poll?.id ?? 0,
    question: poll.question.trim(),
    allow_multiple: max !== 1,
    min_choices: pollMinChoices(poll),
    max_choices: max,
    show_results: poll.showResults,
    show_results_before_vote: poll.showResults && poll.showResultsBeforeVote,
    show_voters: poll.showVoters,
    allow_vote_change: poll.allowVoteChange,
    closes_at: closesAt,
    is_closed: false,
    can_see_results: false,
    total_voters: null,
    my_option_ids: [],
    options: poll.options.map((o, index) => ({
      id: -(index + 1),
      label: o.label.trim(),
      position: index,
      votes_count: null,
    })),
  };
}
