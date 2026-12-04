"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { CATEGORY_KEYS, type CategoryKey } from "@/lib/calendar/types";
import { isCustomFilterKey, type FilterKey } from "@/lib/calendar/calendar-types";
import { isStoreCode } from "@/lib/calendar/feed-types";

/**
 * Calendar UI preferences — only what should survive a reload.
 *
 * View and date are NOT here: they live in the page URL (`?view=&date=`) so
 * the topbar can deep-link and the back button works. The search query is
 * page-local and never persisted.
 */
interface CalendarPrefsState {
  /**
   * Visible event types. `null` = every type (no filter) — and stays so when a new type appears, which a list of
   * keys could not: a super admin's new type must show up without anyone re-ticking it. A list = exactly these
   * (the calendar's own categories, and `type:<name>` for a super admin's own type).
   */
  filters: FilterKey[] | null;
  /** "YYYY-MM-DD" the topbar badge was last cleared ("Mark all seen"). */
  seenDay: string | null;
  /**
   * Store numbers the Calendar page shows. `null` = just the dashboard's
   * selected store, following it when it changes (the default). Set only when
   * the user picks other stores; picking exactly the dashboard store clears it.
   */
  storeCodes: string[] | null;
  /** The mini calendar beside the main view (wide screens). Shown by default. */
  railOpen: boolean;
  /** The Day view's Schedule panel beside the hour grid (lg+). Shown by default. */
  dayPanelOpen: boolean;
  /** Cancelled events and tasks are hidden unless this is on (the Filter popover's last row). */
  showCancelled: boolean;
  /**
   * Bumped after every create/update/delete so each open view (page, topbar)
   * refetches. Not persisted.
   */
  revision: number;

  /** Flip one type; `offered` = the types on offer right now (so turning one off from "every type" knows the rest). */
  toggleCategory: (key: FilterKey, offered: readonly FilterKey[]) => void;
  toggleRail: () => void;
  toggleDayPanel: () => void;
  toggleCancelled: () => void;
  onlyCategory: (key: FilterKey) => void;
  showAll: () => void;
  hideAll: () => void;
  markSeen: (day: string) => void;
  setStoreCodes: (codes: string[] | null) => void;
  bumpRevision: () => void;
}

export const useCalendarStore = create<CalendarPrefsState>()(
  persist(
    (set) => ({
      filters: null,
      seenDay: null,
      storeCodes: null,
      railOpen: true,
      dayPanelOpen: true,
      showCancelled: false,
      revision: 0,

      toggleCategory: (key, offered) =>
        set((s) => {
          const current = s.filters ?? offered;
          const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
          // Everything on again is "every type", not a list that new types would be missing from.
          return { filters: offered.every((k) => next.includes(k)) ? null : next };
        }),
      onlyCategory: (key) => set({ filters: [key] }),
      showAll: () => set({ filters: null }),
      hideAll: () => set({ filters: [] }),
      markSeen: (day) => set({ seenDay: day }),
      setStoreCodes: (codes) => set({ storeCodes: codes && codes.length ? [...codes] : null }),
      bumpRevision: () => set((s) => ({ revision: s.revision + 1 })),
      toggleRail: () => set((s) => ({ railOpen: !s.railOpen })),
      toggleDayPanel: () => set((s) => ({ dayPanelOpen: !s.dayPanelOpen })),
      toggleCancelled: () => set((s) => ({ showCancelled: !s.showCancelled })),
    }),
    {
      name: "calendar-prefs",
      storage: createJSONStorage(() => localStorage),
      // v1 added the "other" category; v2 added the feed categories (dough,
      // data, inventory, tasks, reminders, sales); v3 replaced the "only this
      // store" switch (`scope`) with the store selection (`storeCodes`); v4
      // added the mini calendar's `railOpen` and the Day view's `dayPanelOpen`
      // (missing = shown, see `merge`); v5 made "other" a real filter again (until then
      // it rode along with All, so a saved "every type but Other" meant All); v6 made
      // `filters` `null` for "every type" (a super admin's own types come and go, so a
      // list of keys could not stay "all"): a saved list that has every named type, or
      // that includes Other (which used to hold all of those types), becomes `null`; v7 took
      // the Other filter away (an event whose type is not on the list shows under All only),
      // so a list that still names Other becomes `null` too (e.g. a saved "only Other").
      // Someone who had every type on (the default) should see new categories
      // too, not have them silently filtered out. An old `scope: "all"` is
      // dropped: it only ever meant "load everything", not a chosen set.
      version: 7,
      migrate: (persisted, version) => {
        const p = (persisted ?? {}) as Partial<CalendarPrefsState> & { scope?: unknown };
        const v0: CategoryKey[] = ["birthday", "cleaning", "shift", "milestone", "maintenance", "meeting"];
        const v1: CategoryKey[] = [...v0, "other"];
        if (version < 1 && Array.isArray(p.filters)) {
          if (v0.every((k) => p.filters!.includes(k))) p.filters = [...p.filters, "other"];
        }
        if (version < 2 && Array.isArray(p.filters)) {
          if (v1.every((k) => p.filters!.includes(k))) p.filters = [...CATEGORY_KEYS];
        }
        if (version < 5 && Array.isArray(p.filters)) {
          const named = CATEGORY_KEYS.filter((k) => k !== "other");
          if (named.every((k) => p.filters!.includes(k))) p.filters = [...CATEGORY_KEYS];
        }
        if (version < 6 && Array.isArray(p.filters)) {
          const named = CATEGORY_KEYS.filter((k) => k !== "other");
          if (p.filters.includes("other") || named.every((k) => p.filters!.includes(k))) p.filters = null;
        }
        if (version < 7 && Array.isArray(p.filters) && p.filters.includes("other")) p.filters = null;
        delete p.scope;
        return p as CalendarPrefsState;
      },
      partialize: (s) => ({
        filters: s.filters,
        seenDay: s.seenDay,
        storeCodes: s.storeCodes,
        railOpen: s.railOpen,
        dayPanelOpen: s.dayPanelOpen,
        showCancelled: s.showCancelled,
      }),
      // Drop category keys that no longer exist after a taxonomy change, and
      // anything in the saved store list that isn't a store number.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<CalendarPrefsState>;
        const codes = Array.isArray(p.storeCodes) ? p.storeCodes.filter(isStoreCode) : [];
        return {
          ...current,
          filters:
            p.filters === null
              ? null
              : Array.isArray(p.filters)
                ? p.filters.filter((k): k is FilterKey => typeof k === "string" && ((CATEGORY_KEYS as readonly string[]).includes(k) || isCustomFilterKey(k)))
                : current.filters,
          seenDay: typeof p.seenDay === "string" ? p.seenDay : current.seenDay,
          storeCodes: codes.length ? codes : null,
          railOpen: typeof p.railOpen === "boolean" ? p.railOpen : current.railOpen,
          dayPanelOpen: typeof p.dayPanelOpen === "boolean" ? p.dayPanelOpen : current.dayPanelOpen,
          showCancelled: typeof p.showCancelled === "boolean" ? p.showCancelled : current.showCancelled,
        };
      },
    },
  ),
);
