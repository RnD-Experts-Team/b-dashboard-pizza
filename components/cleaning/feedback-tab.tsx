"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Lock, PenLine, RefreshCw, Store as StoreIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import {
  canReadCleaningFeedback,
  canWriteCleaningFeedback,
} from "@/lib/auth/cleaning-access";
import { useCleaningStore } from "@/lib/store/cleaning.store";
import {
  EMPTY_STORE_FEEDBACK,
  useCleaningFeedbackStore,
} from "@/lib/store/cleaning-feedback.store";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import type { CleaningFeedback } from "@/types/cleaning.types";
import { CleaningErrorState } from "./cleaning-error";
import { FeedbackComposer } from "./feedback-compose";
import { FeedbackList, FeedbackListSkeleton } from "./feedback-inbox";
import { StorePicker, type StoreOption } from "./store-picker";

/**
 * Feedback between auditors and store managers (Dec 2026 guide §4) — one tab,
 * adapting to who is looking:
 *
 *  - the auditor (cleaning specialist) gets a compose box;
 *  - the store manager gets the inbox, with an unread filter and "Mark read";
 *  - someone with both (e.g. a super admin) gets both.
 *
 * What is offered follows the access rules (`canReadCleaningFeedback` /
 * `canWriteCleaningFeedback`); the backend stays the authority and a refusal
 * (403) is shown as such.
 */
export function FeedbackTab() {
  const t = useTranslations("cleaningChart");
  const tf = useTranslations("cleaningChart.feedback");
  const { overviewStores, canAccessRoute, hasAnyRole, hasAuthRule, user } = useAuthStore();
  const { selectedStore } = useSelectedStoreStore();
  const tasks = useCleaningStore((s) => s.tasks);
  const fetchTasks = useCleaningStore((s) => s.fetchTasks);

  // Same store list the sidebar's own switcher uses — already scoped to what
  // THIS user can reach.
  const options: StoreOption[] = useMemo(
    () =>
      (overviewStores ?? []).map((s) => ({
        id: Number(s.id),
        code: s.storeId ?? s.id,
        name: s.name,
      })),
    [overviewStores]
  );
  const [store, setStore] = useState<StoreOption | null>(null);
  useEffect(() => {
    if (store) return;
    if (selectedStore) {
      setStore({
        id: Number(selectedStore.id),
        code: selectedStore.storeId,
        name: selectedStore.name,
      });
    } else if (options.length > 0) {
      setStore(options[0]);
    }
  }, [store, selectedStore, options]);

  // Follow the sidebar's store switcher afterwards too, so this tab and the
  // unread badge on its label never describe two different stores. (The tab's
  // own picker can still be used to look at another one.)
  const lastSelectedId = useRef(selectedStore?.id);
  useEffect(() => {
    if (!selectedStore || selectedStore.id === lastSelectedId.current) return;
    lastSelectedId.current = selectedStore.id;
    setStore({
      id: Number(selectedStore.id),
      code: selectedStore.storeId,
      name: selectedStore.name,
    });
  }, [selectedStore]);

  const storeKey = store ? String(store.id) : undefined;
  const canRead = canReadCleaningFeedback({ canAccessRoute, hasAnyRole }, storeKey);
  const canWrite = canWriteCleaningFeedback({ canAccessRoute, hasAuthRule }, storeKey);

  const feedback =
    useCleaningFeedbackStore((s) => (store ? s.byStore[store.id] : undefined)) ??
    EMPTY_STORE_FEEDBACK;
  const load = useCleaningFeedbackStore((s) => s.load);
  const markRead = useCleaningFeedbackStore((s) => s.markRead);
  const [markingId, setMarkingId] = useState<number | null>(null);

  // (Re)load whenever the store changes — Radix unmounts inactive tabs, so this
  // also runs each time the tab is opened.
  useEffect(() => {
    if (store && canRead) void load(store.id);
  }, [store?.id, canRead, load]);

  // The compose box's "About" picker lists this store's tasks. Asked once; a
  // refusal just leaves the picker out (the message can still be general).
  const askedTasks = useRef(false);
  useEffect(() => {
    if (!canWrite || askedTasks.current || tasks.length > 0) return;
    askedTasks.current = true;
    void fetchTasks();
  }, [canWrite, tasks.length, fetchTasks]);
  const storeTasks = useMemo(
    () =>
      store
        ? tasks
            .filter((task) => task.stores.some((s) => s.id === store.id))
            .map((task) => ({ id: task.id, name: task.name }))
        : [],
    [tasks, store]
  );

  const handleMarkRead = async (item: CleaningFeedback) => {
    if (!store) return;
    setMarkingId(item.id);
    try {
      await markRead(store.id, item.id, store.code);
    } catch (err) {
      toast.error(err instanceof CleaningError ? err.message : tf("toasts.readFailed"));
    } finally {
      setMarkingId(null);
    }
  };

  const unreadOnly = feedback.unreadOnly;
  const segments: { unread: boolean; label: string; count?: number }[] = [
    { unread: false, label: tf("inbox.all") },
    { unread: true, label: tf("inbox.unread"), count: feedback.unreadCount },
  ];

  if (!store) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
        <StoreIcon className="h-8 w-8 text-muted-foreground" />
        <div className="space-y-1">
          <p className="text-sm font-medium">{t("page.noStoreTitle")}</p>
          <p className="max-w-sm text-xs text-muted-foreground">{t("page.noStoreDescription")}</p>
        </div>
      </div>
    );
  }

  if (!canRead && !canWrite) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
        <Lock className="h-8 w-8 text-muted-foreground" />
        <div className="space-y-1">
          <p className="text-sm font-medium">{t("page.noAccessTitle")}</p>
          <p className="max-w-sm text-xs text-muted-foreground">{tf("noAccess")}</p>
        </div>
      </div>
    );
  }

  // Both halves (a super admin) sit side by side from lg — write on the start
  // side, the messages beside it. The reader alone (a store manager) gets the
  // full page width; the writer alone (an auditor) a single compact card.
  const both = canWrite && canRead;

  return (
    <div className="flex flex-col gap-5">
      {/* Flat toolbar, same as the other tabs: the store picker at its natural
          width on the start side, refresh at the end. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StorePicker
            options={options}
            value={store.id}
            onChange={setStore}
            loading={options.length === 0}
          />
        </div>
        {canRead && (
          <Button
            variant="outline"
            size="icon"
            onClick={() => void load(store.id)}
            disabled={feedback.loading}
            aria-label={tf("inbox.refresh")}
          >
            <RefreshCw className={cn("h-4 w-4", feedback.loading && "animate-spin")} />
          </Button>
        )}
      </div>

      <div
        className={cn(
          both
            ? "grid items-start gap-5 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]"
            : canRead
              ? // A manager's inbox uses the whole page (user-requested 2026-12-04).
                "w-full"
              : "w-full max-w-xl"
        )}
      >
        {canWrite && (
          <section
            className={cn(
              "overflow-hidden rounded-xl border bg-card",
              both && "lg:sticky lg:top-4"
            )}
          >
            <header className="flex items-center gap-3 border-b px-4 py-3.5 sm:px-5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <PenLine className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="font-heading text-sm font-semibold">{tf("compose.title")}</h3>
                <p className="truncate text-xs text-muted-foreground">
                  {tf("compose.subtitle", { store: store.name })}
                </p>
              </div>
            </header>
            <div className="p-4 sm:p-5">
              {/* Keyed by store so switching stores never carries a half-written draft over. */}
              <FeedbackComposer key={store.id} storeId={store.id} tasks={storeTasks} />
              {!canRead && (
                <p className="mt-4 text-xs text-muted-foreground">{tf("writeOnlyNote")}</p>
              )}
            </div>
          </section>
        )}

        {canRead && (
          <section className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <h3 className="font-heading text-sm font-semibold">{tf("inbox.title")}</h3>
                <p className="truncate text-xs text-muted-foreground">
                  {tf("inbox.subtitle", { store: store.name })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex gap-0.5 rounded-lg border bg-muted/40 p-0.5">
                  {segments.map((segment) => (
                    <button
                      key={String(segment.unread)}
                      type="button"
                      aria-pressed={unreadOnly === segment.unread}
                      onClick={() => void load(store.id, { unreadOnly: segment.unread })}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                        unreadOnly === segment.unread
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {segment.label}
                      {segment.count != null && segment.count > 0 && (
                        <span className="rounded-full bg-primary px-1.5 text-[11px] tabular-nums text-primary-foreground">
                          {segment.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Before the first answer arrives nothing is "loading" yet for one
                render — treat "never loaded, no error" as loading so a manager
                never sees a false "No feedback yet" flash. */}
            {!feedback.loaded && !feedback.error ? (
              <FeedbackListSkeleton />
            ) : feedback.error && !feedback.loaded ? (
              <CleaningErrorState error={feedback.error} onRetry={() => void load(store.id)} />
            ) : (
              <>
                {feedback.error && (
                  <p className="text-xs text-destructive">{feedback.error.message}</p>
                )}
                <FeedbackList
                  items={feedback.items}
                  unreadOnly={unreadOnly}
                  viewerId={user?.id}
                  markingId={markingId}
                  onMarkRead={(item) => void handleMarkRead(item)}
                />
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
