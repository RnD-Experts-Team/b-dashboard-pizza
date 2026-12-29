import { isValidActionUrl } from "./action";
import {
  ANNOUNCEMENT_SETTING_KEYS,
  DEFAULT_ANNOUNCEMENT_SETTINGS,
  type Announcement,
  type AnnouncementAttachment,
  type AnnouncementAuthor,
  type AnnouncementComment,
  type AnnouncementMediaType,
  type AnnouncementAudience,
  type AnnouncementMention,
  type AudienceRole,
  type AudienceStore,
  type AnnouncementPoll,
  type AnnouncementPollOption,
  type AnnouncementQuestion,
  type AnnouncementReport,
  type AnnouncementSettings,
  type CommentMediaType,
  type DocumentUploadResult,
  type GifResult,
  type ImageUploadResult,
  type LikeResult,
  type PageResult,
  type PollVoter,
  type ReportAnswer,
  type ReportComment,
  type ReportLiker,
  type ReportListKey,
  type ReportPage,
  type ReportPerson,
  type ReportPoll,
  type ReportQuestion,
  type ReportRowByList,
  type ReportsOverview,
  type ReportViewer,
  type ReportVoter,
  type VideoChunkResult,
  type VideoInitResult,
} from "@/types/announcement.types";

/**
 * Reading the backend's answers defensively.
 *
 * The contract says what each endpoint returns; these helpers make the
 * services tolerant of the harmless variations Laravel produces (a bare array
 * vs `{ data: [...] }`, a resource wrapped in `{ data: {...} }`, ids as numeric
 * strings, an omitted nullable field) so the stores and UI can rely on the
 * types in `types/announcement.types.ts`.
 */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function num(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function bool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1") return true;
  if (value === 0 || value === "0") return false;
  return fallback;
}

const MEDIA_TYPES: readonly string[] = ["image", "gif", "video"];

function mediaType(value: unknown): AnnouncementMediaType | null {
  return typeof value === "string" && MEDIA_TYPES.includes(value)
    ? (value as AnnouncementMediaType)
    : null;
}

function commentMediaType(value: unknown): CommentMediaType | null {
  return value === "image" || value === "gif" ? value : null;
}

/** `{ data: X }` -> X, otherwise the value itself. */
export function unwrapResource(value: unknown): unknown {
  const r = asRecord(value);
  return r && "data" in r && asRecord(r.data) ? r.data : value;
}

/** A bare array, `{ data: [...] }`, or null for neither. */
export function unwrapList(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  const r = asRecord(value);
  if (r && Array.isArray(r.data)) return r.data;
  return null;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Settings, mentions, polls                                                 */
/* ────────────────────────────────────────────────────────────────────────── */

/** Always the full set: a missing key is the documented default (true). */
export function normalizeSettings(raw: unknown): AnnouncementSettings {
  const r = asRecord(raw) ?? {};
  const out = { ...DEFAULT_ANNOUNCEMENT_SETTINGS };
  for (const key of ANNOUNCEMENT_SETTING_KEYS) {
    if (r[key] !== undefined && r[key] !== null) out[key] = bool(r[key], out[key]);
  }
  return out;
}

export function normalizeMention(raw: unknown): AnnouncementMention | null {
  const r = asRecord(raw);
  const id = num(r?.id);
  const name = str(r?.name)?.trim();
  return id !== null && name ? { id, name } : null;
}

export function normalizeMentions(raw: unknown): AnnouncementMention[] {
  const out: AnnouncementMention[] = [];
  const seen = new Set<number>();
  for (const item of unwrapList(raw) ?? []) {
    const m = normalizeMention(item);
    if (m && !seen.has(m.id)) {
      seen.add(m.id);
      out.push(m);
    }
  }
  return out;
}

/** A list of non-empty strings without repeats (a missing or broken field is an empty list). */
function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const s = typeof item === "string" ? item.trim() : "";
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/** `GET /announcements/audience/roles`: `{ data: [{ name, users_count }] }`, A–Z as sent. */
export function normalizeAudienceRoles(raw: unknown): AudienceRole[] {
  const out: AudienceRole[] = [];
  const seen = new Set<string>();
  for (const item of unwrapList(raw) ?? []) {
    const r = asRecord(item);
    const name = str(r?.name)?.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, users_count: Math.max(0, num(r?.users_count) ?? 0) });
  }
  return out;
}

/** `GET /announcements/audience/stores`: `{ data: [{ id, users_count }] }` (ids are the store codes). */
export function normalizeAudienceStores(raw: unknown): AudienceStore[] {
  const out: AudienceStore[] = [];
  const seen = new Set<string>();
  for (const item of unwrapList(raw) ?? []) {
    const r = asRecord(item);
    const idValue = r?.id;
    const id = (typeof idValue === "string" ? idValue : typeof idValue === "number" ? String(idValue) : "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, users_count: Math.max(0, num(r?.users_count) ?? 0) });
  }
  return out;
}

function numOrNull(value: unknown): number | null {
  return value === null || value === undefined ? null : num(value);
}

/** One attached file; null when it has no usable id or link. */
export function normalizeAttachment(raw: unknown): AnnouncementAttachment | null {
  const r = asRecord(raw);
  const id = num(r?.id);
  const url = str(r?.url);
  if (!r || id === null || !url) return null;
  return {
    id,
    name: str(r.name) ?? "",
    mime_type: str(r.mime_type) ?? "",
    size_bytes: Math.max(0, num(r.size_bytes) ?? 0),
    download_required: bool(r.download_required),
    url,
  };
}

/** The list in the order the server sent it; missing (old data) = []. */
export function normalizeAttachments(raw: unknown): AnnouncementAttachment[] {
  const out: AnnouncementAttachment[] = [];
  for (const item of unwrapList(raw) ?? []) {
    const a = normalizeAttachment(item);
    if (a) out.push(a);
  }
  return out;
}

/** null for "no poll" (or a poll the reader can't make sense of). */
export function normalizePoll(raw: unknown): AnnouncementPoll | null {
  const r = asRecord(unwrapResource(raw));
  if (!r) return null;
  const options: AnnouncementPollOption[] = [];
  for (const [index, item] of (unwrapList(r.options) ?? []).entries()) {
    const o = asRecord(item);
    const id = num(o?.id);
    if (!o || id === null) continue;
    options.push({
      id,
      label: str(o.label) ?? "",
      position: num(o.position) ?? index,
      votes_count: numOrNull(o.votes_count),
    });
  }
  options.sort((a, b) => a.position - b.position);

  const maxRaw = r.max_choices;
  const max = maxRaw === null || maxRaw === undefined ? null : num(maxRaw);
  const canSee = bool(r.can_see_results);
  const mine = Array.isArray(r.my_option_ids)
    ? r.my_option_ids.map((v) => num(v)).filter((v): v is number => v !== null)
    : [];

  return {
    id: num(r.id) ?? 0,
    question: str(r.question) ?? "",
    allow_multiple: r.allow_multiple !== undefined ? bool(r.allow_multiple) : max !== 1,
    min_choices: Math.max(1, num(r.min_choices) ?? 1),
    max_choices: max,
    show_results: bool(r.show_results, true),
    show_results_before_vote: bool(r.show_results_before_vote),
    show_voters: bool(r.show_voters),
    allow_vote_change: bool(r.allow_vote_change, true),
    closes_at: str(r.closes_at),
    is_closed: bool(r.is_closed),
    can_see_results: canSee,
    total_voters: canSee ? numOrNull(r.total_voters) : null,
    my_option_ids: mine,
    // Counts the server withheld stay null, never 0.
    options: canSee ? options : options.map((o) => ({ ...o, votes_count: null })),
  };
}

/**
 * null for "no question" (or one the reader can't make sense of). Also reads the
 * bare answer of `PUT /announcements/{id}/question/answer`, which is the
 * question itself. `answers_count` stays absent when the endpoint left it out
 * (only the admin list / create / update carry it).
 */
export function normalizeQuestion(raw: unknown): AnnouncementQuestion | null {
  const r = asRecord(unwrapResource(raw));
  if (!r) return null;
  const id = num(r.id);
  const text = str(r.text);
  if (id === null || text === null) return null;
  const mine = str(r.my_answer);
  const q: AnnouncementQuestion = {
    id,
    text,
    // Required unless the server says otherwise (its default, and what older answers carried).
    required: bool(r.required, true),
    // An empty answer is "not answered": the server never stores one.
    my_answer: mine !== null && mine.trim() !== "" ? mine : null,
    answered_at: mine !== null && mine.trim() !== "" ? str(r.answered_at) : null,
  };
  const answers = num(r.answers_count);
  if (answers !== null) q.answers_count = Math.max(0, answers);
  return q;
}

export function normalizePollVoter(raw: unknown): PollVoter {
  const r = asRecord(raw) ?? {};
  return { id: num(r.id) ?? 0, name: str(r.name) ?? "" };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Announcements                                                             */
/* ────────────────────────────────────────────────────────────────────────── */

/** The button: dropped whole when the link is not one we may open (never `javascript:` and the like). */
function normalizeAction(
  label: unknown,
  url: unknown,
): { action_label: string | null; action_url: string | null } {
  const href = str(url)?.trim() ?? "";
  if (!isValidActionUrl(href)) return { action_label: null, action_url: null };
  return { action_label: str(label)?.trim() || null, action_url: href };
}

/** `{ id, name }`, or null when there is no author (old or system-made posts). */
export function normalizeAuthor(raw: unknown): AnnouncementAuthor | null {
  const r = asRecord(raw);
  const id = num(r?.id);
  const name = str(r?.name)?.trim();
  return id !== null && id > 0 && name ? { id, name } : null;
}

export function normalizeAnnouncement(raw: unknown): Announcement {
  const r = asRecord(unwrapResource(raw)) ?? {};
  const audience: AnnouncementAudience =
    r.audience === "users" || r.audience === "roles" ? r.audience : "everyone";
  const a: Announcement = {
    id: num(r.id) ?? 0,
    type: str(r.type) || "general",
    title: str(r.title) ?? "",
    body: str(r.body) ?? "",
    version: str(r.version),
    is_active: bool(r.is_active, true),
    is_pinned: bool(r.is_pinned),
    starts_at: str(r.starts_at),
    ends_at: str(r.ends_at),
    media_url: str(r.media_url),
    media_poster_url: str(r.media_poster_url),
    media_type: mediaType(r.media_type),
    media_width: num(r.media_width),
    media_height: num(r.media_height),
    media_duration_seconds: num(r.media_duration_seconds),
    color_start: str(r.color_start),
    color_end: str(r.color_end),
    ...normalizeAction(r.action_label, r.action_url),
    targeted: bool(r.targeted),
    audience,
    audience_locked: bool(r.audience_locked),
    recipients_count: Math.max(0, num(r.recipients_count) ?? 0),
    audience_roles: audience === "roles" ? stringList(r.audience_roles) : null,
    audience_store_ids: audience === "roles" ? stringList(r.audience_store_ids) : null,
    // A server that does not send it yet (or an old post) is the old behaviour: the author is in.
    include_author: bool(r.include_author, true),
    settings: normalizeSettings(r.settings),
    poll: normalizePoll(r.poll),
    question: normalizeQuestion(r.question),
    mentions: normalizeMentions(r.mentions),
    attachments: normalizeAttachments(r.attachments),
    author: normalizeAuthor(r.author),
    created_at: str(r.created_at) ?? "",
    updated_at: str(r.updated_at) ?? "",
  };

  // Optional fields stay absent when the endpoint didn't send them, so "not
  // included" can be told apart from zero / false.
  const likes = num(r.likes_count);
  if (likes !== null) a.likes_count = likes;
  if (r.liked_by_me !== undefined) a.liked_by_me = bool(r.liked_by_me);
  if (r.seen !== undefined) a.seen = bool(r.seen);
  const comments = num(r.comments_count);
  if (comments !== null) a.comments_count = comments;
  const views = num(r.views_count);
  if (views !== null) a.views_count = views;

  // A media url without a type (or the reverse) is unusable.
  if (!a.media_url || !a.media_type) {
    a.media_url = null;
    a.media_type = null;
  }
  return a;
}

export function normalizeAnnouncementList(raw: unknown): Announcement[] {
  return (unwrapList(raw) ?? []).map(normalizeAnnouncement);
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Pages                                                                     */
/* ────────────────────────────────────────────────────────────────────────── */

/**
 * Laravel `{ data, links, meta }`, the older flat `{ current_page, data,
 * last_page, total, per_page }`, or a bare array (one page, no more).
 */
export function normalizePage<T>(
  raw: unknown,
  mapItem: (item: unknown) => T,
  requested: { page: number; perPage: number },
): PageResult<T> {
  const items = (unwrapList(raw) ?? []).map(mapItem);
  const r = asRecord(raw);
  const meta = asRecord(r?.meta) ?? r;

  const page = num(meta?.current_page) ?? requested.page;
  const perPage = num(meta?.per_page) ?? requested.perPage;
  const total = num(meta?.total) ?? items.length;
  const lastPage = Math.max(
    page,
    num(meta?.last_page) ?? (perPage > 0 ? Math.max(1, Math.ceil(total / perPage)) : 1),
  );
  return { items, page, lastPage, perPage, total };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Comments                                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

export function normalizeComment(raw: unknown): AnnouncementComment {
  const r = asRecord(unwrapResource(raw)) ?? {};
  const user = asRecord(r.user);
  const userId = user ? (num(user.id) ?? str(user.id)) : null;
  const authorId = num(r.user_id) ?? str(r.user_id) ?? userId ?? 0;

  const mediaUrl = str(r.media_url);
  const type = commentMediaType(r.media_type);

  return {
    id: num(r.id) ?? 0,
    announcement_id: num(r.announcement_id) ?? 0,
    parent_id: num(r.parent_id),
    replies_count: Math.max(0, num(r.replies_count) ?? 0),
    user_id: authorId,
    body: str(r.body),
    media_url: mediaUrl && type ? mediaUrl : null,
    media_type: mediaUrl && type ? type : null,
    likes_count: num(r.likes_count) ?? 0,
    liked_by_me: bool(r.liked_by_me),
    user: user
      ? { id: userId ?? authorId, name: str(user.name) ?? "" }
      : null,
    mentions: normalizeMentions(r.mentions),
    created_at: str(r.created_at) ?? "",
    updated_at: str(r.updated_at) ?? "",
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Reports                                                                   */
/* ────────────────────────────────────────────────────────────────────────── */

function count(value: unknown): number {
  return Math.max(0, num(value) ?? 0);
}

/** The reports' `{ data, meta }` page. */
export function normalizeReportPage<T>(raw: unknown, mapItem: (item: unknown) => T): ReportPage<T> {
  const r = asRecord(raw) ?? {};
  const data = (unwrapList(raw) ?? []).map(mapItem);
  const meta = asRecord(r.meta) ?? r;
  const perPage = num(meta.per_page) ?? (data.length || 25);
  const total = num(meta.total) ?? data.length;
  const current = num(meta.current_page) ?? 1;
  return {
    data,
    meta: {
      current_page: current,
      per_page: perPage,
      total,
      last_page: Math.max(current, num(meta.last_page) ?? Math.max(1, Math.ceil(total / Math.max(1, perPage)))),
    },
  };
}

export function normalizeReportPerson(raw: unknown): ReportPerson {
  const r = asRecord(raw) ?? {};
  return { id: num(r.id) ?? 0, name: str(r.name) ?? "", email: str(r.email) };
}

export function normalizeReportViewer(raw: unknown): ReportViewer {
  return { ...normalizeReportPerson(raw), seen_at: str(asRecord(raw)?.seen_at) };
}

export function normalizeReportLiker(raw: unknown): ReportLiker {
  return { ...normalizeReportPerson(raw), liked_at: str(asRecord(raw)?.liked_at) };
}

export function normalizeReportVoter(raw: unknown): ReportVoter {
  const r = asRecord(raw) ?? {};
  return {
    ...normalizeReportPerson(raw),
    option_id: num(r.option_id),
    option_label: str(r.option_label),
    voted_at: str(r.voted_at),
  };
}

export function normalizeReportComment(raw: unknown): ReportComment {
  const c = normalizeComment(raw);
  return {
    id: c.id,
    body: c.body,
    media_url: c.media_url,
    media_type: c.media_type,
    likes_count: c.likes_count,
    user: c.user,
    mentions: c.mentions,
    created_at: c.created_at,
  };
}

export function normalizeReportAnswer(raw: unknown): ReportAnswer {
  const r = asRecord(raw) ?? {};
  return {
    ...normalizeReportPerson(raw),
    answer: str(r.answer) ?? "",
    answered_at: str(r.answered_at),
  };
}

/** One list page, by list name (the `?list=` answer). */
export const REPORT_ROW_READERS: { [K in ReportListKey]: (raw: unknown) => ReportRowByList[K] } = {
  viewers: normalizeReportViewer,
  unseen: normalizeReportPerson,
  likers: normalizeReportLiker,
  comments: normalizeReportComment,
  voters: normalizeReportVoter,
  not_voted: normalizeReportPerson,
  answers: normalizeReportAnswer,
  not_answered: normalizeReportPerson,
};

export function normalizeReport(raw: unknown): AnnouncementReport {
  const r = asRecord(raw) ?? {};
  const a = asRecord(r.announcement) ?? {};
  const s = asRecord(r.summary) ?? {};
  const comments = asRecord(r.comments) ?? {};
  const p = asRecord(r.poll);

  let poll: ReportPoll | null = null;
  if (p) {
    const maxRaw = p.max_choices;
    poll = {
      id: num(p.id) ?? 0,
      question: str(p.question) ?? "",
      allow_multiple: bool(p.allow_multiple),
      min_choices: Math.max(1, num(p.min_choices) ?? 1),
      max_choices: maxRaw === null || maxRaw === undefined ? null : num(maxRaw),
      closes_at: str(p.closes_at),
      is_closed: bool(p.is_closed),
      audience_count: count(p.audience_count),
      total_voters: count(p.total_voters),
      not_voted_count: count(p.not_voted_count),
      options: (unwrapList(p.options) ?? []).map((item) => {
        const o = asRecord(item) ?? {};
        return {
          id: num(o.id) ?? 0,
          label: str(o.label) ?? "",
          votes_count: count(o.votes_count),
          percent: Math.max(0, num(o.percent) ?? 0),
        };
      }),
      voters: normalizeReportPage(p.voters, normalizeReportVoter),
      not_voted: normalizeReportPage(p.not_voted, normalizeReportPerson),
    };
  }

  const qr = asRecord(r.question);
  let question: ReportQuestion | null = null;
  if (qr) {
    question = {
      id: num(qr.id) ?? 0,
      text: str(qr.text) ?? "",
      required: bool(qr.required, true),
      audience_count: count(qr.audience_count),
      answers_count: count(qr.answers_count),
      not_answered_count: count(qr.not_answered_count),
      answer_rate: Math.max(0, num(qr.answer_rate) ?? 0),
      answers: normalizeReportPage(qr.answers, normalizeReportAnswer),
      not_answered: normalizeReportPage(qr.not_answered, normalizeReportPerson),
    };
  }

  return {
    announcement: {
      id: num(a.id) ?? 0,
      title: str(a.title) ?? "",
      is_active: bool(a.is_active, true),
      starts_at: str(a.starts_at),
      ends_at: str(a.ends_at),
      created_at: str(a.created_at) ?? "",
      author: normalizeAuthor(a.author),
    },
    summary: {
      audience_count: count(s.audience_count),
      views_count: count(s.views_count),
      view_rate: Math.max(0, num(s.view_rate) ?? 0),
      likes_count: count(s.likes_count),
      comments_count: count(s.comments_count),
      commenters_count: count(s.commenters_count),
      mentions_count: count(s.mentions_count),
      poll_voters: count(s.poll_voters),
      question_answers: count(s.question_answers),
    },
    viewers: normalizeReportPage(r.viewers, normalizeReportViewer),
    unseen: normalizeReportPage(r.unseen, normalizeReportPerson),
    likers: normalizeReportPage(r.likers, normalizeReportLiker),
    comments: {
      ...normalizeReportPage(r.comments, normalizeReportComment),
      top_commenters: (unwrapList(comments.top_commenters) ?? []).flatMap((item) => {
        const t = asRecord(item);
        const u = asRecord(t?.user);
        if (!t || !u) return [];
        return [
          {
            user: { id: num(u.id) ?? str(u.id) ?? 0, name: str(u.name) ?? "" },
            comments_count: count(t.comments_count),
          },
        ];
      }),
    },
    poll,
    question,
  };
}

export function normalizeReportsOverview(raw: unknown): ReportsOverview {
  const r = asRecord(raw) ?? {};
  const a = asRecord(r.announcements) ?? {};
  const e = asRecord(r.engagement) ?? {};
  return {
    announcements: {
      total: count(a.total),
      live: count(a.live),
      scheduled: count(a.scheduled),
      ended: count(a.ended),
      inactive: count(a.inactive),
    },
    engagement: {
      views: count(e.views),
      likes: count(e.likes),
      comments: count(e.comments),
      poll_voters: count(e.poll_voters),
      question_answers: count(e.question_answers),
      mentions: count(e.mentions),
    },
    top_announcements: (unwrapList(r.top_announcements) ?? []).flatMap((item) => {
      const t = asRecord(item);
      const id = num(t?.id);
      if (!t || id === null) return [];
      return [
        {
          id,
          title: str(t.title) ?? "",
          views_count: count(t.views_count),
          likes_count: count(t.likes_count),
          comments_count: count(t.comments_count),
        },
      ];
    }),
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Media                                                                     */
/* ────────────────────────────────────────────────────────────────────────── */

export function normalizeGif(raw: unknown): GifResult | null {
  const r = asRecord(raw);
  if (!r) return null;
  const url = str(r.url);
  const preview = str(r.preview_url) ?? url;
  if (!url || !preview) return null;
  const id = r.id === undefined || r.id === null ? url : String(r.id);
  return {
    id,
    preview_url: preview,
    url,
    width: num(r.width) ?? 0,
    height: num(r.height) ?? 0,
  };
}

export function normalizeGifList(raw: unknown): GifResult[] {
  const out: GifResult[] = [];
  for (const item of unwrapList(raw) ?? []) {
    const gif = normalizeGif(item);
    if (gif) out.push(gif);
  }
  return out;
}

export function normalizeImageUpload(
  raw: unknown,
  fallbackType: "image" | "gif" = "image",
): ImageUploadResult {
  const r = asRecord(unwrapResource(raw)) ?? {};
  return {
    media_path: str(r.media_path) ?? "",
    media_url: str(r.media_url) ?? "",
    media_type: r.media_type === "gif" ? "gif" : r.media_type === "image" ? "image" : fallbackType,
  };
}

export function normalizeDocumentUpload(raw: unknown, fallbackName = ""): DocumentUploadResult {
  const r = asRecord(unwrapResource(raw)) ?? {};
  return {
    path: str(r.path) ?? "",
    url: str(r.url) ?? "",
    name: str(r.name) ?? fallbackName,
    mime_type: str(r.mime_type) ?? "",
    size_bytes: Math.max(0, num(r.size_bytes) ?? 0),
  };
}

export function normalizeVideoInit(raw: unknown): VideoInitResult {
  const r = asRecord(unwrapResource(raw)) ?? {};
  return {
    upload_uuid: str(r.upload_uuid) ?? "",
    total_chunks: num(r.total_chunks) ?? 0,
  };
}

export function normalizeChunkResult(raw: unknown): VideoChunkResult {
  const r = asRecord(unwrapResource(raw)) ?? {};
  if (r.status === "complete" && str(r.media_path)) {
    return {
      status: "complete",
      media_path: str(r.media_path) ?? "",
      media_url: str(r.media_url) ?? "",
      media_type: "video",
      file_size: num(r.file_size) ?? 0,
      width: num(r.width),
      height: num(r.height),
      duration_seconds: num(r.duration_seconds),
    };
  }
  return {
    status: "pending",
    received: num(r.received) ?? 0,
    total: num(r.total) ?? 0,
  };
}

export function normalizeLike(raw: unknown): LikeResult {
  const r = asRecord(unwrapResource(raw)) ?? {};
  return {
    liked: bool(r.liked),
    likes_count: Math.max(0, num(r.likes_count) ?? 0),
  };
}
