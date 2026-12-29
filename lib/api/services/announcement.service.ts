import axios from "axios";
import type {
  Announcement,
  AnnouncementMention,
  AudienceRole,
  AudienceStore,
  AnnouncementPoll,
  AnnouncementQuestion,
  CreateAnnouncementPayload,
  LikeResult,
  PageResult,
  PollVoter,
  UpdateAnnouncementPayload,
} from "@/types/announcement.types";
import {
  normalizeAnnouncement,
  normalizeAnnouncementList,
  normalizeLike,
  normalizeAudienceRoles,
  normalizeAudienceStores,
  normalizeMention,
  normalizeMentions,
  normalizePage,
  normalizePoll,
  normalizePollVoter,
  normalizeQuestion,
} from "@/lib/announcements/normalize";
import { RECIPIENTS_MAX, RECIPIENTS_PAGE_SIZE } from "@/lib/announcements/audience";

export const VOTERS_PAGE_SIZE = 25;
/** The author plus 500 people, a page of 50 at a time, and one to spare. */
const RECIPIENTS_MAX_PAGES = Math.ceil((RECIPIENTS_MAX + 1) / RECIPIENTS_PAGE_SIZE) + 1;
export const MENTION_SEARCH_LIMIT = 8;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Auth helper — reads the Zustand-persisted token from localStorage       */
/*                                                                          */
/*  Bare axios on purpose, never `axiosClient`: its 401 interceptor logs    */
/*  the user out, and a 401 here can just mean "not synced into the         */
/*  Notifications service yet".                                             */
/* ────────────────────────────────────────────────────────────────────────── */

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("auth-token");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed?.state?.token ?? null;
  } catch {
    return null;
  }
}

function buildHeaders() {
  const token = getToken();
  if (!token) throw new Error("Not logged in.");
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

const REQUEST_TIMEOUT_MS = 15_000;
const ADMIN_PAGE_SIZE = 15;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Service                                                                 */
/*                                                                          */
/*  Every method throws the raw axios error; callers turn it into an        */
/*  `AnnouncementError` with `parseAnnouncementError`.                      */
/* ────────────────────────────────────────────────────────────────────────── */

export const announcementService = {
  /**
   * Visible announcements for the current user (active, inside their window),
   * with `seen` / `liked_by_me` / `likes_count`.
   * GET /api/announcements/visible
   */
  async getVisibleAnnouncements(signal?: AbortSignal): Promise<Announcement[]> {
    const { data } = await axios.get<unknown>("/api/announcements/visible", {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeAnnouncementList(data);
  },

  /**
   * Announcements this user has not marked seen, oldest first.
   * GET /api/announcements/unseen
   */
  async getUnseenAnnouncements(signal?: AbortSignal): Promise<Announcement[]> {
    const { data } = await axios.get<unknown>("/api/announcements/unseen", {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeAnnouncementList(data);
  },

  /**
   * One page of the admin list (always everything, newest settings included).
   * GET /api/announcements?page=&per_page=
   */
  async listAdmin(
    { page = 1, perPage = ADMIN_PAGE_SIZE }: { page?: number; perPage?: number } = {},
    signal?: AbortSignal,
  ): Promise<PageResult<Announcement>> {
    const { data } = await axios.get<unknown>("/api/announcements", {
      headers: buildHeaders(),
      params: { page, per_page: perPage },
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizePage(data, normalizeAnnouncement, { page, perPage });
  },

  /**
   * One announcement.
   * GET /api/announcements/:id
   */
  async getAnnouncement(id: number, signal?: AbortSignal): Promise<Announcement> {
    const { data } = await axios.get<unknown>(`/api/announcements/${id}`, {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeAnnouncement(data);
  },

  /**
   * Create an announcement (admin).
   * POST /api/announcements
   */
  async createAnnouncement(
    payload: CreateAnnouncementPayload,
    signal?: AbortSignal,
  ): Promise<Announcement> {
    const { data } = await axios.post<unknown>("/api/announcements", payload, {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeAnnouncement(data);
  },

  /**
   * Partial update (admin): send only the changed keys.
   * PUT /api/announcements/:id
   */
  async updateAnnouncement(
    id: number,
    payload: UpdateAnnouncementPayload,
    signal?: AbortSignal,
  ): Promise<Announcement> {
    const { data } = await axios.put<unknown>(`/api/announcements/${id}`, payload, {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeAnnouncement(data);
  },

  /**
   * Delete an announcement (admin). The backend also deletes its own uploaded
   * media file, never a picked GIF.
   * DELETE /api/announcements/:id
   */
  async deleteAnnouncement(id: number, signal?: AbortSignal): Promise<void> {
    await axios.delete(`/api/announcements/${id}`, {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
  },

  /**
   * Mark announcements as seen.
   * POST /api/announcements/mark-seen
   */
  async markAnnouncementsSeen(ids: number[], signal?: AbortSignal): Promise<void> {
    await axios.post(
      "/api/announcements/mark-seen",
      { announcement_ids: ids },
      { headers: buildHeaders(), timeout: REQUEST_TIMEOUT_MS, signal },
    );
  },

  /**
   * Like or unlike (a toggle). The answer is the resulting state.
   * POST /api/announcements/:id/like
   */
  async toggleLike(id: number, signal?: AbortSignal): Promise<LikeResult> {
    const { data } = await axios.post<unknown>(`/api/announcements/${id}/like`, undefined, {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeLike(data);
  },

  /**
   * Vote: `optionIds` is the user's WHOLE vote (again with other ids replaces it).
   * The answer is the updated poll; use it as is, never recount.
   * PUT /api/announcements/:id/poll/vote
   */
  async vote(id: number, optionIds: number[], signal?: AbortSignal): Promise<AnnouncementPoll | null> {
    const { data } = await axios.put<unknown>(
      `/api/announcements/${id}/poll/vote`,
      { option_ids: optionIds },
      { headers: buildHeaders(), timeout: REQUEST_TIMEOUT_MS, signal },
    );
    return normalizePoll(data);
  },

  /**
   * Remove the vote. The answer is the updated poll (`my_option_ids: []`).
   * DELETE /api/announcements/:id/poll/vote
   */
  async removeVote(id: number, signal?: AbortSignal): Promise<AnnouncementPoll | null> {
    const { data } = await axios.delete<unknown>(`/api/announcements/${id}/poll/vote`, {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizePoll(data);
  },

  /**
   * Answer the post's question (or replace the earlier answer). The reply is the
   * updated question, with `my_answer` and `answered_at` filled in.
   * PUT /api/announcements/:id/question/answer
   */
  async answerQuestion(id: number, answer: string, signal?: AbortSignal): Promise<AnnouncementQuestion | null> {
    const { data } = await axios.put<unknown>(
      `/api/announcements/${id}/question/answer`,
      { answer },
      { headers: buildHeaders(), timeout: REQUEST_TIMEOUT_MS, signal },
    );
    return normalizeQuestion(data);
  },

  /**
   * Who voted (only when the poll shows voters and the user sees results; 403 otherwise).
   * GET /api/announcements/:id/poll/voters
   */
  async listVoters(
    id: number,
    { optionId, page = 1, perPage = VOTERS_PAGE_SIZE }: { optionId?: number | null; page?: number; perPage?: number } = {},
    signal?: AbortSignal,
  ): Promise<PageResult<PollVoter>> {
    const { data } = await axios.get<unknown>(`/api/announcements/${id}/poll/voters`, {
      headers: buildHeaders(),
      params: { page, per_page: perPage, ...(optionId ? { option_id: optionId } : {}) },
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizePage(data, normalizePollVoter, { page, perPage });
  },

  /**
   * The @ picker search: whoever it returns can be mentioned.
   * GET /api/announcements/mentions/users?q=&limit=
   */
  async searchMentionUsers(
    query: string,
    limit = MENTION_SEARCH_LIMIT,
    signal?: AbortSignal,
  ): Promise<AnnouncementMention[]> {
    const { data } = await axios.get<unknown>("/api/announcements/mentions/users", {
      headers: buildHeaders(),
      params: { q: query, limit },
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeMentions(data);
  },

  /**
   * The roles a post can be aimed at, with how many people hold each right now (admin only).
   * GET /api/announcements/audience/roles
   */
  async listAudienceRoles(signal?: AbortSignal): Promise<AudienceRole[]> {
    const { data } = await axios.get<unknown>("/api/announcements/audience/roles", {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeAudienceRoles(data);
  },

  /**
   * The stores where people hold those roles (none = every role), with how many (admin only).
   * The roles travel as `role[]=…` repeated, built by hand: it is the one spelling the server reads.
   * GET /api/announcements/audience/stores
   */
  async listAudienceStores(roles: readonly string[], signal?: AbortSignal): Promise<AudienceStore[]> {
    const query = roles.map((role) => `role[]=${encodeURIComponent(role)}`).join("&");
    const { data } = await axios.get<unknown>(
      `/api/announcements/audience/stores${query ? `?${query}` : ""}`,
      { headers: buildHeaders(), timeout: REQUEST_TIMEOUT_MS, signal },
    );
    return normalizeAudienceStores(data);
  },

  /**
   * EVERY person a "specific people" post is for (the author is in the list: the
   * caller removes them). Reads the pages one after another and fails as a whole:
   * half a list sent back on a save would take access away from the rest.
   * GET /api/announcements/:id/recipients
   */
  async listRecipients(id: number, signal?: AbortSignal): Promise<AnnouncementMention[]> {
    const all: AnnouncementMention[] = [];
    const seen = new Set<number>();
    for (let page = 1; page <= RECIPIENTS_MAX_PAGES; page++) {
      const { data } = await axios.get<unknown>(`/api/announcements/${id}/recipients`, {
        headers: buildHeaders(),
        params: { page, per_page: RECIPIENTS_PAGE_SIZE },
        timeout: REQUEST_TIMEOUT_MS,
        signal,
      });
      const result = normalizePage(data, normalizeMention, { page, perPage: RECIPIENTS_PAGE_SIZE });
      let added = 0;
      for (const person of result.items) {
        if (person && !seen.has(person.id)) {
          seen.add(person.id);
          all.push(person);
          added++;
        }
      }
      // The last page, or a server that ignores `page` and repeats itself.
      if (page >= result.lastPage || added === 0) break;
    }
    return all;
  },
};
