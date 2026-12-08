import { create } from "zustand";
import { cleaningService, CleaningError } from "@/lib/api/services/cleaning.service";
import type { CleaningFeedback, CreateFeedbackPayload } from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Feedback to the store manager — per-store inbox state.                    */
/*                                                                            */
/*  Lives in a store (not component state) because Radix unmounts inactive    */
/*  tab content: the "Feedback" tab's unread badge has to survive the user    */
/*  being on another tab. There is no websocket — the badge is refreshed on   */
/*  page open, when the store changes, and when the tab becomes visible again.*/
/* ────────────────────────────────────────────────────────────────────────── */

function asError(err: unknown): CleaningError {
  return err instanceof CleaningError
    ? err
    : new CleaningError("Something went wrong.", "UNKNOWN");
}

export interface StoreFeedback {
  items: CleaningFeedback[];
  /** Unread messages in the whole store, whatever filter the list is showing. */
  unreadCount: number;
  loading: boolean;
  error: CleaningError | null;
  /** True once a full list load has finished for this store. */
  loaded: boolean;
  /** The filter `items` was loaded with. */
  unreadOnly: boolean;
}

/** One shared object for "nothing loaded yet" — a selector that returned a fresh
 *  object on every call would re-render its component forever. */
export const EMPTY_STORE_FEEDBACK: StoreFeedback = Object.freeze({
  items: [],
  unreadCount: 0,
  loading: false,
  error: null,
  loaded: false,
  unreadOnly: false,
}) as StoreFeedback;

interface FeedbackState {
  byStore: Record<number, StoreFeedback>;
  /** `silent` keeps what is on screen (no spinner, errors swallowed) — for
   *  background refreshes that must never replace good data with an error. */
  load: (storeId: number, opts?: { unreadOnly?: boolean; silent?: boolean }) => Promise<void>;
  /** Cheap: asks for one unread message just to read `unread_count`. */
  refreshUnread: (storeId: number) => Promise<void>;
  send: (storeId: number, payload: CreateFeedbackPayload) => Promise<CleaningFeedback>;
  /** Optimistic; rolled back (by reloading) if the server refuses. */
  markRead: (storeId: number, feedbackId: number, storeCode?: string | null) => Promise<void>;
  reset: () => void;
}

/** Latest load wins — a slow answer for an earlier request must not land last. */
const loadSeq: Record<number, number> = {};
/**
 * Bumped by every "Mark read". A list or count that was asked for BEFORE the
 * click was answered with the old picture (the message still unread) — letting
 * it land would put the message back and restore the old count.
 */
const markEpoch: Record<number, number> = {};
const epochOf = (storeId: number) => markEpoch[storeId] ?? 0;

export const useCleaningFeedbackStore = create<FeedbackState>((set, get) => {
  const patch = (storeId: number, partial: Partial<StoreFeedback>) =>
    set((s) => ({
      byStore: {
        ...s.byStore,
        [storeId]: { ...(s.byStore[storeId] ?? EMPTY_STORE_FEEDBACK), ...partial },
      },
    }));

  return {
    byStore: {},

    load: async (storeId, opts = {}) => {
      const prev = get().byStore[storeId] ?? EMPTY_STORE_FEEDBACK;
      const unreadOnly = opts.unreadOnly ?? prev.unreadOnly;
      const seq = (loadSeq[storeId] = (loadSeq[storeId] ?? 0) + 1);
      const epoch = epochOf(storeId);

      patch(storeId, opts.silent ? { unreadOnly } : { unreadOnly, loading: true, error: null });
      try {
        const list = await cleaningService.listFeedback(storeId, { unreadOnly });
        if (seq !== loadSeq[storeId]) return;
        if (epoch !== epochOf(storeId)) {
          // A message was marked read while this was in flight — ask again
          // rather than show the picture from before the click.
          void get().load(storeId, { unreadOnly, silent: opts.silent });
          return;
        }
        patch(storeId, {
          items: list.items,
          unreadCount: list.unreadCount,
          loading: false,
          error: null,
          loaded: true,
        });
      } catch (err) {
        if (seq !== loadSeq[storeId]) return;
        if (opts.silent) return;
        // The list on screen still belongs to the OLD filter — put the filter
        // back so "Unread" isn't lit over a list that includes read messages.
        patch(storeId, { loading: false, error: asError(err), unreadOnly: prev.unreadOnly });
      }
    },

    refreshUnread: async (storeId) => {
      const epoch = epochOf(storeId);
      try {
        const list = await cleaningService.listFeedback(storeId, { unreadOnly: true, limit: 1 });
        // Marked read meanwhile: the count already moved, and this is the old one.
        if (epoch !== epochOf(storeId)) return;
        patch(storeId, { unreadCount: list.unreadCount });
      } catch {
        /* the badge is only a hint — a failed check leaves it as it was */
      }
    },

    send: async (storeId, payload) => {
      const created = await cleaningService.createFeedback(storeId, payload);
      // Quietly refresh so a sender who may also read this store's inbox sees
      // their message there (a sender who may not simply gets nothing).
      void get().load(storeId, { silent: true });
      return created;
    },

    markRead: async (storeId, feedbackId, storeCode) => {
      const before = get().byStore[storeId];
      const target = before?.items.find((i) => i.id === feedbackId);
      if (!before || !target || target.readAt) return;

      markEpoch[storeId] = epochOf(storeId) + 1;
      const optimisticReadAt = new Date().toISOString();
      patch(storeId, {
        // In the "unread only" view a read message simply leaves the list.
        items: before.unreadOnly
          ? before.items.filter((i) => i.id !== feedbackId)
          : before.items.map((i) => (i.id === feedbackId ? { ...i, readAt: optimisticReadAt } : i)),
        unreadCount: Math.max(0, before.unreadCount - 1),
      });

      try {
        const updated = await cleaningService.markFeedbackRead(feedbackId, storeCode);
        const now = get().byStore[storeId];
        if (updated?.readAt && now && !now.unreadOnly) {
          // The server's FIRST read time is the real one.
          patch(storeId, {
            items: now.items.map((i) =>
              i.id === feedbackId ? { ...i, readAt: updated.readAt, readBy: updated.readBy } : i
            ),
          });
        }
      } catch (err) {
        // Put the truth back, then let the caller say what went wrong.
        void get().load(storeId, { silent: true });
        throw err;
      }
    },

    reset: () => {
      // Answers still on their way belong to whoever asked — drop them.
      for (const key of Object.keys(loadSeq)) loadSeq[Number(key)] += 1;
      for (const key of Object.keys(markEpoch)) markEpoch[Number(key)] += 1;
      set({ byStore: {} });
    },
  };
});
