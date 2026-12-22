import { create } from "zustand";
import axios from "axios";
import { toast } from "sonner";
import type {
  AnnouncementComment,
  CreateCommentPayload,
  LikeResult,
} from "@/types/announcement.types";
import {
  REPLIES_PAGE_SIZE,
  announcementCommentsService,
} from "@/lib/api/services/announcement-comments.service";
import {
  parseAnnouncementError,
  type AnnouncementError,
} from "@/lib/announcements/errors";
import {
  useAnnouncementStore,
  type LoadStatus,
  type StoreResult,
} from "./announcement.store";

/**
 * Comment threads, keyed by announcement id. Each thread is loaded on demand
 * (when a post's comments are opened), oldest first, a page at a time.
 *
 *  - `load` / `loadMore`  page 1, then the next pages appended
 *  - `post`               appends the new comment, total + 1; with `parent_id`
 *                         it is a reply: added under its comment, whose
 *                         `replies_count` goes up (the thread's own posting /
 *                         postError stay untouched: the reply box keeps its own)
 *  - `remove`             optimistic, put back (in place) if the server refuses;
 *                         `asModerator` uses the admin route (anyone's comment)
 *  - `toggleLike`         the same intent model as announcement likes
 *  - `loadReplies` / `loadMoreReplies`  one comment's replies, keyed by its id
 *
 * Comment text and field errors come back as `AnnouncementError` (`fieldErrors`
 * keys: `body`, `media_path`, `media_type`).
 */

export interface ThreadState {
  items: AnnouncementComment[];
  page: number;
  lastPage: number;
  total: number;
  perPage: number;
  status: LoadStatus;
  error: AnnouncementError | null;
  loadingMore: boolean;
  loadMoreError: AnnouncementError | null;
  posting: boolean;
  postError: AnnouncementError | null;
}

export const EMPTY_THREAD: ThreadState = Object.freeze({
  items: [],
  page: 0,
  lastPage: 0,
  total: 0,
  perPage: 10,
  status: "idle",
  error: null,
  loadingMore: false,
  loadMoreError: null,
  posting: false,
  postError: null,
}) as ThreadState;

/** One comment's replies (one level only), oldest first. */
export interface RepliesState {
  items: AnnouncementComment[];
  page: number;
  lastPage: number;
  total: number;
  perPage: number;
  status: LoadStatus;
  error: AnnouncementError | null;
  loadingMore: boolean;
}

export const EMPTY_REPLIES: RepliesState = Object.freeze({
  items: [],
  page: 0,
  lastPage: 0,
  total: 0,
  perPage: REPLIES_PAGE_SIZE,
  status: "idle",
  error: null,
  loadingMore: false,
}) as RepliesState;

interface CommentsState {
  threads: Record<number, ThreadState>;
  /** Parent comment id -> its replies (comment ids are unique across posts). */
  replies: Record<number, RepliesState>;
  /** `${announcementId}:${commentId}` -> the like state the user last chose. */
  likeIntent: Record<string, boolean>;
}

interface CommentsActions {
  load: (
    announcementId: number,
    options?: { force?: boolean },
    signal?: AbortSignal,
  ) => Promise<void>;
  loadMore: (announcementId: number, signal?: AbortSignal) => Promise<void>;
  post: (
    announcementId: number,
    input: CreateCommentPayload,
  ) => Promise<StoreResult<{ comment: AnnouncementComment }>>;
  remove: (
    announcementId: number,
    commentId: number,
    options?: { asModerator?: boolean },
  ) => Promise<StoreResult>;
  /** Page 1 of a comment's replies (skipped when already loaded, unless `force`). */
  loadReplies: (announcementId: number, parentId: number, options?: { force?: boolean }) => Promise<void>;
  loadMoreReplies: (announcementId: number, parentId: number) => Promise<void>;
  toggleLike: (announcementId: number, commentId: number) => void;
  clearPostError: (announcementId: number) => void;
  /** Forget a thread (its comments are re-fetched next time it opens). */
  reset: (announcementId: number) => void;
}

export type AnnouncementCommentsStore = CommentsState & CommentsActions;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Helpers                                                                   */
/* ────────────────────────────────────────────────────────────────────────── */

function isCancelled(err: unknown): boolean {
  return axios.isCancel(err) || parseAnnouncementError(err).kind === "cancelled";
}

function toastError(error: AnnouncementError) {
  if (error.kind === "cancelled") return;
  toast.error(error.message);
}

function omitKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

function chronological(a: AnnouncementComment, b: AnnouncementComment): number {
  const ta = Date.parse(a.created_at);
  const tb = Date.parse(b.created_at);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
  return a.id - b.id;
}

function mergeComments(
  existing: AnnouncementComment[],
  incoming: AnnouncementComment[],
): AnnouncementComment[] {
  const ids = new Set(incoming.map((c) => c.id));
  return [...existing.filter((c) => !ids.has(c.id)), ...incoming].sort(chronological);
}

function threadOf(state: CommentsState, announcementId: number): ThreadState {
  return state.threads[announcementId] ?? EMPTY_THREAD;
}

function withThread(
  state: CommentsState,
  announcementId: number,
  patch: Partial<ThreadState> | ((thread: ThreadState) => Partial<ThreadState>),
): Pick<CommentsState, "threads"> {
  const current = threadOf(state, announcementId);
  const next = typeof patch === "function" ? patch(current) : patch;
  return {
    threads: { ...state.threads, [announcementId]: { ...current, ...next } },
  };
}

function repliesOf(state: CommentsState, parentId: number): RepliesState {
  return state.replies[parentId] ?? EMPTY_REPLIES;
}

function withReplies(
  state: CommentsState,
  parentId: number,
  patch: Partial<RepliesState> | ((replies: RepliesState) => Partial<RepliesState>),
): Pick<CommentsState, "replies"> {
  const current = repliesOf(state, parentId);
  const next = typeof patch === "function" ? patch(current) : patch;
  return { replies: { ...state.replies, [parentId]: { ...current, ...next } } };
}

/** The parent whose loaded replies hold `commentId`, or null for a top-level comment. */
function parentOfReply(state: CommentsState, commentId: number): number | null {
  for (const [parentId, replies] of Object.entries(state.replies)) {
    if (replies.items.some((c) => c.id === commentId)) return Number(parentId);
  }
  return null;
}

/** A comment wherever it is shown: in its post's thread, or in a comment's replies. */
function findComment(
  state: CommentsState,
  announcementId: number,
  commentId: number,
): AnnouncementComment | undefined {
  const top = state.threads[announcementId]?.items.find((c) => c.id === commentId);
  if (top) return top;
  const parentId = parentOfReply(state, commentId);
  return parentId === null ? undefined : state.replies[parentId].items.find((c) => c.id === commentId);
}

function patchComment(
  state: CommentsState,
  announcementId: number,
  commentId: number,
  patch: Partial<AnnouncementComment> | ((comment: AnnouncementComment) => Partial<AnnouncementComment>),
): Pick<CommentsState, "threads" | "replies"> {
  const apply = (c: AnnouncementComment) =>
    c.id === commentId ? { ...c, ...(typeof patch === "function" ? patch(c) : patch) } : c;

  const thread = state.threads[announcementId];
  const threads =
    thread && thread.items.some((c) => c.id === commentId)
      ? withThread(state, announcementId, { items: thread.items.map(apply) }).threads
      : state.threads;

  const parentId = parentOfReply(state, commentId);
  const replies =
    parentId === null
      ? state.replies
      : withReplies(state, parentId, (r) => ({ items: r.items.map(apply) })).replies;

  return { threads, replies };
}

const likeKey = (announcementId: number, commentId: number) =>
  `${announcementId}:${commentId}`;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Like intents (same model as the announcement store; see there)            */
/* ────────────────────────────────────────────────────────────────────────── */

const likeInflight = new Set<string>();
const likeConfirmed = new Map<string, { liked: boolean; count: number }>();

async function runLikeLoop(announcementId: number, commentId: number): Promise<void> {
  const key = likeKey(announcementId, commentId);
  likeInflight.add(key);
  try {
    for (;;) {
      let result: LikeResult;
      try {
        result = await announcementCommentsService.toggleLike(announcementId, commentId);
      } catch (err) {
        const base = likeConfirmed.get(key);
        useAnnouncementCommentsStore.setState((state) => ({
          ...(base
            ? patchComment(state, announcementId, commentId, {
                liked_by_me: base.liked,
                likes_count: base.count,
              })
            : {}),
          likeIntent: omitKey(state.likeIntent, key),
        }));
        likeConfirmed.delete(key);
        toastError(parseAnnouncementError(err, "Could not update your like."));
        return;
      }

      likeConfirmed.set(key, { liked: result.liked, count: result.likes_count });
      const intent = useAnnouncementCommentsStore.getState().likeIntent[key];

      if (intent === undefined || intent === result.liked) {
        useAnnouncementCommentsStore.setState((state) => ({
          ...patchComment(state, announcementId, commentId, {
            liked_by_me: result.liked,
            likes_count: result.likes_count,
          }),
          likeIntent: omitKey(state.likeIntent, key),
        }));
        likeConfirmed.delete(key);
        return;
      }

      useAnnouncementCommentsStore.setState((state) =>
        patchComment(state, announcementId, commentId, {
          liked_by_me: intent,
          likes_count: Math.max(0, result.likes_count + (intent ? 1 : -1)),
        }),
      );
    }
  } finally {
    likeInflight.delete(key);
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Removing a reply (optimistic, put back in place if the server refuses)    */
/* ────────────────────────────────────────────────────────────────────────── */

async function removeReply(
  announcementId: number,
  parentId: number,
  replyId: number,
  request: () => Promise<void>,
): Promise<StoreResult> {
  const store = useAnnouncementCommentsStore;
  const replies = store.getState().replies[parentId];
  const index = replies.items.findIndex((c) => c.id === replyId);
  const removed = replies.items[index];

  const shift = (s: CommentsState, delta: number) => ({
    threads: patchComment(s, announcementId, parentId, (c) => ({
      replies_count: Math.max(0, c.replies_count + delta),
    })).threads,
  });

  store.setState((s) => ({
    ...withReplies(s, parentId, (r) => ({
      items: r.items.filter((c) => c.id !== replyId),
      total: Math.max(0, r.total - 1),
    })),
    ...shift(s, -1),
  }));

  try {
    await request();
    useAnnouncementStore.getState().adjustCommentsCount(announcementId, -1);
    return { ok: true };
  } catch (err) {
    const error = parseAnnouncementError(err, "Could not delete the reply.");
    if (error.kind !== "notFound") {
      store.setState((s) => {
        if (repliesOf(s, parentId).items.some((c) => c.id === replyId)) return {};
        return {
          ...withReplies(s, parentId, (r) => {
            const items = [...r.items];
            items.splice(Math.min(index, items.length), 0, removed);
            return { items, total: r.total + 1 };
          }),
          ...shift(s, 1),
        };
      });
    }
    toastError(error);
    return { ok: false, error };
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Store                                                                     */
/* ────────────────────────────────────────────────────────────────────────── */

/** Latest `load` per thread, so a slow older answer can't overwrite a newer one. */
const loadRequest = new Map<number, number>();

/** Latest `loadReplies` per parent comment. */
const repliesRequest = new Map<number, number>();

export const useAnnouncementCommentsStore = create<AnnouncementCommentsStore>()(
  (set, get) => ({
    threads: {},
    replies: {},
    likeIntent: {},

    load: async (announcementId, options, signal) => {
      const current = threadOf(get(), announcementId);
      if (current.status === "loading") return;
      if (current.status === "success" && !options?.force) return;

      const request = (loadRequest.get(announcementId) ?? 0) + 1;
      loadRequest.set(announcementId, request);
      set((s) => withThread(s, announcementId, { status: "loading", error: null }));

      try {
        const result = await announcementCommentsService.list(
          announcementId,
          { page: 1, perPage: current.perPage },
          signal,
        );
        if (loadRequest.get(announcementId) !== request) return;
        set((s) =>
          withThread(s, announcementId, {
            items: result.items,
            page: result.page,
            lastPage: result.lastPage,
            total: result.total,
            perPage: result.perPage,
            status: "success",
            error: null,
            loadMoreError: null,
          }),
        );
      } catch (err) {
        if (loadRequest.get(announcementId) !== request) return;
        if (isCancelled(err)) {
          // Back to where it was, so the next open tries again.
          set((s) => withThread(s, announcementId, { status: current.status }));
          return;
        }
        set((s) =>
          withThread(s, announcementId, {
            status: "error",
            error: parseAnnouncementError(err, "Could not load comments."),
          }),
        );
      }
    },

    loadMore: async (announcementId, signal) => {
      const thread = threadOf(get(), announcementId);
      if (thread.loadingMore || thread.status !== "success" || thread.page >= thread.lastPage) {
        return;
      }
      const request = loadRequest.get(announcementId) ?? 0;
      set((s) => withThread(s, announcementId, { loadingMore: true, loadMoreError: null }));

      try {
        const result = await announcementCommentsService.list(
          announcementId,
          {
            // As the admin list: after a delete, "the next page" would skip a comment.
            page: Math.min(thread.page + 1, Math.floor(thread.items.length / thread.perPage) + 1),
            perPage: thread.perPage,
          },
          signal,
        );
        if ((loadRequest.get(announcementId) ?? 0) !== request) return;
        set((s) =>
          withThread(s, announcementId, (t) => ({
            items: mergeComments(t.items, result.items),
            page: result.page,
            lastPage: result.lastPage,
            total: Math.max(result.total, t.total),
            loadingMore: false,
          })),
        );
      } catch (err) {
        set((s) =>
          withThread(s, announcementId, {
            loadingMore: false,
            loadMoreError: isCancelled(err)
              ? null
              : parseAnnouncementError(err, "Could not load more comments."),
          }),
        );
      }
    },

    post: async (announcementId, input) => {
      if (input.parent_id !== undefined) {
        try {
          const reply = await announcementCommentsService.create(announcementId, input);
          // The server may file it under another comment (a reply to a reply).
          const parentId = reply.parent_id ?? input.parent_id;
          set((s) => ({
            ...withReplies(s, parentId, (r) => ({
              items: mergeComments(r.items, [reply]),
              total: r.total + 1,
            })),
            ...{
              threads: patchComment(s, announcementId, parentId, (c) => ({
                replies_count: c.replies_count + 1,
              })).threads,
            },
          }));
          useAnnouncementStore.getState().adjustCommentsCount(announcementId, 1);
          return { ok: true, comment: reply };
        } catch (err) {
          return { ok: false, error: parseAnnouncementError(err, "Could not post your reply.") };
        }
      }

      set((s) => withThread(s, announcementId, { posting: true, postError: null }));
      try {
        const comment = await announcementCommentsService.create(announcementId, input);
        set((s) =>
          withThread(s, announcementId, (t) => ({
            posting: false,
            items: mergeComments(t.items, [comment]),
            total: t.total + 1,
            // A thread that was never opened is now "loaded" with just this one:
            // opening it must still fetch the rest, so leave `status` alone.
          })),
        );
        useAnnouncementStore.getState().adjustCommentsCount(announcementId, 1);
        return { ok: true, comment };
      } catch (err) {
        const error = parseAnnouncementError(err, "Could not post your comment.");
        set((s) => withThread(s, announcementId, { posting: false, postError: error }));
        return { ok: false, error };
      }
    },

    remove: async (announcementId, commentId, options) => {
      const request = () =>
        options?.asModerator
          ? announcementCommentsService.removeAsModerator(commentId)
          : announcementCommentsService.remove(announcementId, commentId);

      const parentId = parentOfReply(get(), commentId);
      if (parentId !== null) return removeReply(announcementId, parentId, commentId, request);

      const thread = threadOf(get(), announcementId);
      const index = thread.items.findIndex((c) => c.id === commentId);
      const removed = index >= 0 ? thread.items[index] : null;
      const removedReplies = get().replies[commentId] ?? null;

      if (removed) {
        set((s) => {
          const replies = { ...s.replies };
          delete replies[commentId];
          return {
            ...withThread(s, announcementId, (t) => ({
              items: t.items.filter((c) => c.id !== commentId),
              total: Math.max(0, t.total - 1),
            })),
            replies,
          };
        });
      }

      try {
        await request();
        // Its replies went with it.
        useAnnouncementStore.getState().adjustCommentsCount(announcementId, -(1 + (removed?.replies_count ?? 0)));
        return { ok: true };
      } catch (err) {
        const error = parseAnnouncementError(err, "Could not delete the comment.");
        // 404: someone already deleted it, so it should stay gone.
        if (removed && error.kind !== "notFound") {
          set((s) => ({
            ...withThread(s, announcementId, (t) => {
              if (t.items.some((c) => c.id === commentId)) return {};
              const items = [...t.items];
              items.splice(Math.min(index, items.length), 0, removed);
              return { items, total: t.total + 1 };
            }),
            replies: removedReplies ? { ...s.replies, [commentId]: removedReplies } : s.replies,
          }));
        }
        toastError(error);
        return { ok: false, error };
      }
    },

    loadReplies: async (announcementId, parentId, options) => {
      const current = repliesOf(get(), parentId);
      if (current.status === "loading") return;
      if (current.status === "success" && !options?.force) return;

      const request = (repliesRequest.get(parentId) ?? 0) + 1;
      repliesRequest.set(parentId, request);
      set((s) => withReplies(s, parentId, { status: "loading", error: null }));

      try {
        const result = await announcementCommentsService.listReplies(announcementId, parentId, {
          page: 1,
          perPage: current.perPage,
        });
        if (repliesRequest.get(parentId) !== request) return;
        set((s) => ({
          ...withReplies(s, parentId, (r) => ({
            // A reply posted before the list was opened stays, in order.
            items: mergeComments(r.items, result.items),
            page: result.page,
            lastPage: result.lastPage,
            total: result.total,
            perPage: result.perPage,
            status: "success",
            error: null,
          })),
          // The real number, in case it moved since the thread was loaded.
          threads: patchComment(s, announcementId, parentId, { replies_count: result.total }).threads,
        }));
      } catch (err) {
        if (repliesRequest.get(parentId) !== request) return;
        set((s) =>
          withReplies(s, parentId, {
            status: isCancelled(err) ? current.status : "error",
            error: isCancelled(err) ? null : parseAnnouncementError(err, "Could not load the replies."),
          }),
        );
      }
    },

    loadMoreReplies: async (announcementId, parentId) => {
      const replies = repliesOf(get(), parentId);
      if (replies.loadingMore || replies.status !== "success" || replies.page >= replies.lastPage) return;
      const request = repliesRequest.get(parentId) ?? 0;
      set((s) => withReplies(s, parentId, { loadingMore: true, error: null }));

      try {
        const result = await announcementCommentsService.listReplies(announcementId, parentId, {
          page: Math.min(replies.page + 1, Math.floor(replies.items.length / replies.perPage) + 1),
          perPage: replies.perPage,
        });
        if ((repliesRequest.get(parentId) ?? 0) !== request) return;
        set((s) =>
          withReplies(s, parentId, (r) => ({
            items: mergeComments(r.items, result.items),
            page: result.page,
            lastPage: result.lastPage,
            total: Math.max(result.total, r.total),
            loadingMore: false,
          })),
        );
      } catch (err) {
        set((s) =>
          withReplies(s, parentId, {
            loadingMore: false,
            error: isCancelled(err) ? null : parseAnnouncementError(err, "Could not load more replies."),
          }),
        );
      }
    },

    toggleLike: (announcementId, commentId) => {
      const state = get();
      const comment = findComment(state, announcementId, commentId);
      if (!comment) return;

      const key = likeKey(announcementId, commentId);
      const showing = state.likeIntent[key] ?? comment.liked_by_me;
      const desired = !showing;

      if (!likeConfirmed.has(key)) {
        likeConfirmed.set(key, { liked: comment.liked_by_me, count: comment.likes_count });
      }

      set((s) => ({
        ...patchComment(s, announcementId, commentId, {
          liked_by_me: desired,
          likes_count: Math.max(0, comment.likes_count + (desired ? 1 : -1)),
        }),
        likeIntent: { ...s.likeIntent, [key]: desired },
      }));

      if (!likeInflight.has(key)) void runLikeLoop(announcementId, commentId);
    },

    clearPostError: (announcementId) =>
      set((s) =>
        s.threads[announcementId]?.postError
          ? withThread(s, announcementId, { postError: null })
          : s,
      ),

    reset: (announcementId) =>
      set((s) => {
        if (!s.threads[announcementId]) return s;
        const threads = { ...s.threads };
        const replies = { ...s.replies };
        for (const comment of threads[announcementId].items) {
          delete replies[comment.id];
          repliesRequest.delete(comment.id);
        }
        delete threads[announcementId];
        loadRequest.delete(announcementId);
        return { threads, replies };
      }),
  }),
);

/* ────────────────────────────────────────────────────────────────────────── */
/*  Selectors                                                                 */
/* ────────────────────────────────────────────────────────────────────────── */

/** A thread, or a stable empty one (safe to use as a zustand selector result). */
export const selectThread =
  (announcementId: number) =>
  (s: AnnouncementCommentsStore): ThreadState =>
    s.threads[announcementId] ?? EMPTY_THREAD;

/** A comment's replies, or a stable empty set. */
export const selectReplies =
  (parentId: number) =>
  (s: AnnouncementCommentsStore): RepliesState =>
    s.replies[parentId] ?? EMPTY_REPLIES;
