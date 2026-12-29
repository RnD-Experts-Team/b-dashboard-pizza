/**
 * Announcement System Types (v2)
 *
 * Mirrors the Notifications service contract documented in
 * `docs/ANNOUNCEMENTS.md`. Read it before changing anything here.
 */

// ============================================================================
// Announcement
// ============================================================================

/** The types the UI knows how to style. The backend sends free text. */
export const KNOWN_ANNOUNCEMENT_TYPES = ["general", "maintenance", "urgent"] as const;
export type AnnouncementType = (typeof KNOWN_ANNOUNCEMENT_TYPES)[number];

export function isKnownAnnouncementType(value: unknown): value is AnnouncementType {
  return (
    typeof value === "string" &&
    (KNOWN_ANNOUNCEMENT_TYPES as readonly string[]).includes(value)
  );
}

export type AnnouncementMediaType = "image" | "gif" | "video";
/** Comments never carry video. */
export type CommentMediaType = "image" | "gif";

// ============================================================================
// Settings, mentions, polls
// ============================================================================

/**
 * Per-post options chosen by the author. Responses always carry all five; the
 * server enforces them too (403 / 422), so hiding things is for the UX only.
 */
export interface AnnouncementSettings {
  /**
   * false: "Got it" in the forced popup works at once (no vote / watch /
   * scroll / download / wait lock). Missing on old data = true.
   */
  require_reading: boolean;
  /** false: posting a comment is a 403. */
  comments_enabled: boolean;
  /** false: liking the post or its comments is a 403. */
  likes_enabled: boolean;
  /** false: a comment with mentions is a 422 (the admin's body mentions always work). */
  mentions_enabled: boolean;
  /** false: `likes_count` is left out of visible / unseen. */
  show_likes_count: boolean;
  /** false: no "new / updated announcement" notification. */
  notify_enabled: boolean;
}

export const DEFAULT_ANNOUNCEMENT_SETTINGS: Readonly<AnnouncementSettings> = Object.freeze({
  require_reading: true,
  comments_enabled: true,
  likes_enabled: true,
  mentions_enabled: true,
  show_likes_count: true,
  notify_enabled: true,
});

export const ANNOUNCEMENT_SETTING_KEYS = [
  "notify_enabled",
  "require_reading",
  "comments_enabled",
  "likes_enabled",
  "mentions_enabled",
  "show_likes_count",
] as const satisfies readonly (keyof AnnouncementSettings)[];

/**
 * Who may see a post: everybody (the default), only the people picked, or everyone
 * who holds the roles picked (optionally only in some stores; the server follows the
 * roles live).
 */
export type AnnouncementAudience = "everyone" | "users" | "roles";

/** One row of `GET /announcements/audience/roles`: a role and how many people hold it right now. */
export interface AudienceRole {
  name: string;
  users_count: number;
}

/** One row of `GET /announcements/audience/stores`: a store code (pizzasys) and how many people hold the roles there. */
export interface AudienceStore {
  id: string;
  users_count: number;
}

/** Someone @mentioned in a body or a comment. Ids, never names: names are not unique. */
export interface AnnouncementMention {
  id: number;
  name: string;
}

export interface AnnouncementPollOption {
  id: number;
  label: string;
  position: number;
  /** null when this user may not see results. */
  votes_count: number | null;
}

/** The poll as THIS user may see it (the admin list always has the counts). */
export interface AnnouncementPoll {
  id: number;
  question: string;
  /** Read-only: true when max_choices is not 1 → checkboxes instead of radios. */
  allow_multiple: boolean;
  min_choices: number;
  /** null = no limit. */
  max_choices: number | null;
  show_results: boolean;
  show_results_before_vote: boolean;
  show_voters: boolean;
  /** false: a vote is final, it can't be changed or removed. */
  allow_vote_change: boolean;
  closes_at: string | null;
  is_closed: boolean;
  /** Computed for THIS user. */
  can_see_results: boolean;
  /** null when can_see_results is false. */
  total_voters: number | null;
  /** What THIS user voted for; [] = hasn't voted. */
  my_option_ids: number[];
  options: AnnouncementPollOption[];
}

/**
 * The ONE question a post can carry (with or without a poll). Required by
 * default (the admin can make it optional, `required`): a required question
 * keeps the post in the popup until it is answered. NOT the same thing as
 * `AnnouncementPoll.question`, which is just the poll's text.
 */
export interface AnnouncementQuestion {
  id: number;
  text: string;
  /**
   * true (the default): whoever is shown the post must answer, and the post stays in
   * the popup until they do. false: optional, the popup works as usual.
   */
  required: boolean;
  /** What THIS user answered; null = hasn't answered yet. */
  my_answer: string | null;
  answered_at: string | null;
  /** Admin list / create / update only. */
  answers_count?: number;
}

/** A file (PDF / Word / Excel) attached to an announcement, as the server returns it. */
export interface AnnouncementAttachment {
  id: number;
  name: string;
  mime_type: string;
  size_bytes: number;
  /** true: in the forced popup, "Got it" waits until this file was opened / downloaded. */
  download_required: boolean;
  /** Safe to use as a link `href`. */
  url: string;
}

/**
 * One item of the `attachments` list on create / update: an existing file
 * (`id`) or a new upload (`path` from `POST /announcements/media/document`).
 */
export type AttachmentInput =
  | { id: number; download_required: boolean }
  | { path: string; name: string; download_required: boolean };

export interface PollVoter {
  id: number;
  name: string;
}

/** Create: question + options required. Update: only the keys that change. */
export interface PollPayload {
  question?: string;
  options?: string[];
  min_choices?: number;
  max_choices?: number | null;
  show_results?: boolean;
  show_results_before_vote?: boolean;
  show_voters?: boolean;
  allow_vote_change?: boolean;
  closes_at?: string | null;
}

export interface Announcement {
  id: number;
  /** Free text on the wire (course types too). Use `typeMetaOf` before styling. */
  type: string;
  title: string;
  /** HTML. Only ever render it through `renderAnnouncementHtml`. */
  body: string;
  version: string | null;
  is_active: boolean;
  is_pinned: boolean;
  starts_at: string | null;
  ends_at: string | null;
  /** READ-ONLY. Safe as an <img>/<video> src. Never send it back. */
  media_url: string | null;
  /** A video's cover photo, captured on the uploading device. */
  media_poster_url?: string | null;
  media_type: AnnouncementMediaType | null;
  /** Video only, null otherwise. */
  media_width: number | null;
  media_height: number | null;
  media_duration_seconds: number | null;
  color_start: string | null;
  color_end: string | null;
  /**
   * An optional button on the post (courses use it to open the course).
   * `action_url` is an app path without the locale (`/dashboard/courses/12`)
   * or an absolute https address; both are null when there is no button.
   */
  action_label: string | null;
  action_url: string | null;
  /** Shown only to specific people (not everyone): the feed marks it "For you". */
  targeted: boolean;
  /**
   * Who may see it. "users" = only the people picked (and the author); anyone else gets 404.
   * Posts that predate the field read as "everyone".
   */
  audience: AnnouncementAudience;
  /** true = made by Courses: the audience is read-only, never sent. */
  audience_locked: boolean;
  /** Admin list, create and update only: the people it reaches right now (the author included); 0 for "everyone". */
  recipients_count: number;
  /** "roles" posts only (A–Z); null for the others. */
  audience_roles: string[] | null;
  /** "roles" posts only; [] = all stores. null for the others. */
  audience_store_ids: string[] | null;
  /**
   * Every audience but a Courses post (Everyone too, since the 2026-12-29 backend update): is the
   * author one of the recipients (the default)? false = the post is not in their feed or popup, they
   * get no New / Updated bell, and they are not counted in `recipients_count` / the report; they can
   * still open it from the manage page and still get a bell for comments. A post that predates the
   * field reads as true.
   */
  include_author: boolean;
  /** Always the full set (defaults filled in when the server leaves it out). */
  settings: AnnouncementSettings;
  /** null when the post has no poll. */
  poll: AnnouncementPoll | null;
  /** null when the post has no question. */
  question: AnnouncementQuestion | null;
  /** People @mentioned in the body. */
  mentions: AnnouncementMention[];
  /** Attached files, in display order. `[]` when there are none (or on old data). */
  attachments: AnnouncementAttachment[];
  /**
   * Present when the endpoint includes it. Left out of visible / unseen when
   * `settings.show_likes_count` is false: then show no number at all.
   */
  likes_count?: number;
  liked_by_me?: boolean;
  /** Only on visible / unseen. */
  seen?: boolean;
  /** Admin list only. */
  comments_count?: number;
  /** Admin list only: how many users have seen it. */
  views_count?: number;
  /**
   * Who wrote the post. null for posts made before the backend kept it, and
   * for posts created by another system (courses): show no author then.
   */
  author: AnnouncementAuthor | null;
  created_at: string;
  updated_at: string;
}

// ============================================================================
// Comments
// ============================================================================

export interface AnnouncementCommentUser {
  id: number | string;
  name: string;
}

export interface AnnouncementAuthor {
  id: number;
  name: string;
}

export interface AnnouncementComment {
  id: number;
  announcement_id: number;
  /** null: a comment on the post. A number: a reply to that (top-level) comment. */
  parent_id: number | null;
  /** Top-level comments only: how many replies it has. */
  replies_count: number;
  user_id: number | string;
  /** A comment needs a body or media (or both). */
  body: string | null;
  media_url: string | null;
  media_type: CommentMediaType | null;
  likes_count: number;
  liked_by_me: boolean;
  user: AnnouncementCommentUser | null;
  /** People @mentioned in this comment. */
  mentions: AnnouncementMention[];
  created_at: string;
  updated_at: string;
}

export interface CreateCommentPayload {
  body?: string;
  /** From an upload endpoint, or a picked GIF's absolute url. */
  media_path?: string;
  media_type?: CommentMediaType;
  /** Ids of the people @mentioned (max 10, no duplicates). */
  mention_user_ids?: number[];
  /** A reply: the comment it answers (a reply to a reply is filed under its parent by the server). */
  parent_id?: number;
}

// ============================================================================
// Pagination
// ============================================================================

export interface LaravelPageLinks {
  first?: string | null;
  last?: string | null;
  prev?: string | null;
  next?: string | null;
}

export interface LaravelPageMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  from?: number | null;
  to?: number | null;
}

/** Laravel resource pagination: `{ data, links, meta }`. */
export interface LaravelPage<T> {
  data: T[];
  links?: LaravelPageLinks;
  meta?: LaravelPageMeta;
}

/** What the services hand to the stores, whichever shape the backend used. */
export interface PageResult<T> {
  items: T[];
  page: number;
  lastPage: number;
  perPage: number;
  total: number;
}

// ============================================================================
// Media
// ============================================================================

export interface GifResult {
  id: string;
  /** Small, for the picker grid. */
  preview_url: string;
  /** Full-size; this is what gets saved as `media_path`. */
  url: string;
  width: number;
  height: number;
}

export interface ImageUploadResult {
  media_path: string;
  media_url: string;
  media_type: "image" | "gif";
}

/** `POST /announcements/media/document` (201). Send `path` + `name` in `attachments`. */
export interface DocumentUploadResult {
  path: string;
  url: string;
  name: string;
  mime_type: string;
  size_bytes: number;
}

export interface VideoInitPayload {
  total_chunks: number;
  total_size: number;
  original_filename: string;
}

export interface VideoInitResult {
  upload_uuid: string;
  total_chunks: number;
}

/** Optional metadata sent with any ONE chunk; the server remembers it. */
export interface VideoChunkMeta {
  width?: number;
  height?: number;
  duration_seconds?: number;
}

export interface VideoChunkPending {
  status: "pending";
  received: number;
  total: number;
}

export interface VideoChunkComplete {
  status: "complete";
  media_path: string;
  media_url: string;
  media_type: "video";
  file_size: number;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
}

export type VideoChunkResult = VideoChunkPending | VideoChunkComplete;

// ============================================================================
// Likes
// ============================================================================

export interface LikeResult {
  liked: boolean;
  likes_count: number;
}

// ============================================================================
// Create / update payloads
// ============================================================================

/**
 * Every field is optional except `title` and `body` on create. Media is sent as
 * `media_path` (never `media_url`, which is read-only).
 *
 * `null` is how an update clears a nullable field. Whether the backend accepts
 * `media_path: null` / `color_start: null` is open question 3 in
 * `docs/ANNOUNCEMENTS.md`.
 */
export interface CreateAnnouncementPayload {
  type?: string;
  title: string;
  body: string;
  version?: string | null;
  is_active?: boolean;
  is_pinned?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  media_path?: string | null;
  media_type?: AnnouncementMediaType | null;
  media_width?: number | null;
  media_height?: number | null;
  media_duration_seconds?: number | null;
  /** A new video's cover photo (an uploaded picture's path); null removes it. */
  media_poster_path?: string | null;
  color_start?: string | null;
  color_end?: string | null;
  /** The button on the post: both or neither (`null` removes it on update). */
  action_label?: string | null;
  action_url?: string | null;
  /**
   * Who may see it. Left out = unchanged on update, "everyone" on create. Never sent for a
   * Courses post (`audience_locked`).
   */
  audience?: AnnouncementAudience;
  /**
   * The people it is for, WITHOUT the author (the server adds them): 1–500, no repeats. On
   * update this is the FULL new list: people missing from it lose access.
   */
  recipient_user_ids?: number[];
  /** audience "roles": 1–20 role names. On update this replaces the roles (the stores are kept). */
  recipient_roles?: string[];
  /** audience "roles": store codes, optional; [] or left out = all stores. On update [] clears the stores. */
  recipient_store_ids?: string[];
  /**
   * Any audience (Everyone too): false keeps the author out of the recipients ("Include me" unticked).
   * Left out = true on create, unchanged on update. The composer always sends it on create.
   */
  include_author?: boolean;
  /** Partial: keys left out keep their value (or the default on create). */
  settings?: Partial<AnnouncementSettings>;
  /** On update, `null` removes the poll and its votes. */
  poll?: PollPayload | null;
  /**
   * The question: `{ text, required }` adds it; on update `{ text }` and / or
   * `{ required }` changes it, keeping the answers (the server wants `text`
   * every time, `required` left out = unchanged); `null` removes it AND every
   * answer; left out = keep. `required` defaults to true on the server.
   */
  question?: { text: string; required?: boolean } | null;
  /**
   * On update this is the FULL list for the edited text (left out = keep the
   * current mentions, `[]` = remove them all). Only newly added people are notified.
   */
  mention_user_ids?: number[];
  /**
   * The COMPLETE list of attached files, in display order. On update, leaving
   * the key out keeps the files as they are.
   */
  attachments?: AttachmentInput[];
}

/** Partial update: send only the keys that changed. */
export type UpdateAnnouncementPayload = Partial<CreateAnnouncementPayload>;

// ============================================================================
// Admin reports
// ============================================================================

/**
 * The lists one report holds; `voters` / `not_voted` exist only with a poll,
 * `answers` / `not_answered` only with a question.
 */
export const REPORT_LISTS = [
  "viewers",
  "unseen",
  "likers",
  "comments",
  "voters",
  "not_voted",
  "answers",
  "not_answered",
] as const;
export type ReportListKey = (typeof REPORT_LISTS)[number];

export interface ReportFilters {
  /** YYYY-MM-DD, by when the action happened. */
  from?: string;
  to?: string;
  store_id?: string;
}

export interface ReportPageMeta {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
}

export interface ReportPage<T> {
  data: T[];
  meta: ReportPageMeta;
}

export interface ReportPerson {
  id: number;
  name: string;
  email: string | null;
}

export interface ReportViewer extends ReportPerson {
  seen_at: string | null;
}

export interface ReportLiker extends ReportPerson {
  liked_at: string | null;
}

export interface ReportVoter extends ReportPerson {
  option_id: number | null;
  option_label: string | null;
  voted_at: string | null;
}

/** One person's answer to the post's question. */
export interface ReportAnswer extends ReportPerson {
  answer: string;
  answered_at: string | null;
}

export interface ReportComment {
  id: number;
  body: string | null;
  media_url: string | null;
  media_type: CommentMediaType | null;
  likes_count: number;
  user: AnnouncementCommentUser | null;
  mentions: AnnouncementMention[];
  created_at: string;
}

export interface ReportTopCommenter {
  user: AnnouncementCommentUser;
  comments_count: number;
}

export interface ReportSummary {
  audience_count: number;
  views_count: number;
  view_rate: number;
  likes_count: number;
  comments_count: number;
  commenters_count: number;
  mentions_count: number;
  poll_voters: number;
  /** 0 on a post without a question. */
  question_answers: number;
}

export interface ReportPollOption {
  id: number;
  label: string;
  votes_count: number;
  percent: number;
}

export interface ReportPoll {
  id: number;
  question: string;
  allow_multiple: boolean;
  min_choices: number;
  max_choices: number | null;
  closes_at: string | null;
  is_closed: boolean;
  audience_count: number;
  total_voters: number;
  not_voted_count: number;
  options: ReportPollOption[];
  voters: ReportPage<ReportVoter>;
  not_voted: ReportPage<ReportPerson>;
}

export interface ReportQuestion {
  id: number;
  text: string;
  /** false = the question was optional. */
  required: boolean;
  audience_count: number;
  answers_count: number;
  not_answered_count: number;
  /** 0–100. */
  answer_rate: number;
  answers: ReportPage<ReportAnswer>;
  not_answered: ReportPage<ReportPerson>;
}

export interface AnnouncementReport {
  announcement: {
    id: number;
    title: string;
    is_active: boolean;
    starts_at: string | null;
    ends_at: string | null;
    created_at: string;
    author: AnnouncementAuthor | null;
  };
  summary: ReportSummary;
  viewers: ReportPage<ReportViewer>;
  unseen: ReportPage<ReportPerson>;
  likers: ReportPage<ReportLiker>;
  comments: ReportPage<ReportComment> & { top_commenters: ReportTopCommenter[] };
  poll: ReportPoll | null;
  question: ReportQuestion | null;
}

/** One row of any report list, by list. */
export interface ReportRowByList {
  viewers: ReportViewer;
  unseen: ReportPerson;
  likers: ReportLiker;
  comments: ReportComment;
  voters: ReportVoter;
  not_voted: ReportPerson;
  answers: ReportAnswer;
  not_answered: ReportPerson;
}

export interface ReportsOverview {
  announcements: { total: number; live: number; scheduled: number; ended: number; inactive: number };
  engagement: {
    views: number;
    likes: number;
    comments: number;
    poll_voters: number;
    question_answers: number;
    mentions: number;
  };
  top_announcements: {
    id: number;
    title: string;
    views_count: number;
    likes_count: number;
    comments_count: number;
  }[];
}
