import { create } from "zustand";
import { calendarToolboxService, CalendarWriteError, type CalendarWriteErrorKind } from "@/lib/api/services/calendar-toolbox.service";
import { isStandardType, sortTypes, splitTypes, type CalendarType } from "@/lib/calendar/calendar-types";
import { useCalendarStore } from "./calendar.store";

/**
 * The event Type list, shared by everything that shows it (FRONTEND_UPDATE_2026-11-30): the add dialog's Type
 * dropdown and the super admin's "Types" manager, so a type added or renamed in one is there in the other at once.
 * Memory only — it is asked again each time "Add to the calendar" opens (a type may have changed meanwhile).
 *
 * Rename and delete change what events are CALLED, so they also bump the calendar's `revision`: every
 * mounted view asks the (already invalidated) Toolbox feed again and shows the new names.
 */

type Status = "idle" | "loading" | "ready" | "error";

interface CalendarTypesState {
  types: CalendarType[];
  status: Status;
  /** Why the last load failed (`notFound` = this server does not have the list yet). */
  error: CalendarWriteErrorKind | null;
  /** (Re)load the list. A load already running is joined, not repeated. The list on screen stays while it refreshes. */
  load: () => Promise<void>;
  add: (name: string) => Promise<CalendarType>;
  rename: (id: number, name: string) => Promise<CalendarType>;
  remove: (id: number) => Promise<void>;
  /**
   * Bridge until the server holds the standard types by itself (`docs/BACKEND-CALENDAR-DEFAULT-TYPES.md`): create the
   * ones it lacks, one after another, under their exact names. A super admin's explicit click only. Stops at the first
   * failure that would repeat (not allowed, signed out, offline); a name the server says is taken is skipped.
   */
  seedStandard: () => Promise<{ created: number; wanted: number; error: unknown }>;
}

let inFlight: Promise<void> | null = null;

export const useCalendarTypesStore = create<CalendarTypesState>()((set, get) => ({
  types: [],
  status: "idle",
  error: null,

  load: () => {
    if (inFlight) return inFlight;
    // Nothing on screen yet: say it is loading. Otherwise refresh quietly under what is there.
    if (!get().types.length) set({ status: "loading", error: null });
    inFlight = calendarToolboxService
      .listTypes()
      .then((types) => set({ types, status: "ready", error: null }))
      .catch((err) => set({ status: "error", error: err instanceof CalendarWriteError ? err.kind : "other" }))
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  },

  add: async (name) => {
    const type = await calendarToolboxService.createType(name);
    // A deleted name comes back with its old id: replace, never repeat.
    set((s) => ({ types: sortTypes([...s.types.filter((t) => t.id !== type.id), type]), status: "ready", error: null }));
    return type;
  },

  seedStandard: async () => {
    const missing = splitTypes(get().types).missing;
    let created = 0;
    let error: unknown = null;
    for (const m of missing) {
      try {
        const type = await calendarToolboxService.createType(m.name);
        set((s) => ({ types: sortTypes([...s.types.filter((t) => t.id !== type.id), type]), status: "ready", error: null }));
        created++;
      } catch (err) {
        const kind = err instanceof CalendarWriteError ? err.kind : "other";
        // "Taken" (invalid) just means someone made it meanwhile: the reload below shows it.
        if (kind !== "invalid") error ??= err;
        if (kind === "forbidden" || kind === "auth" || kind === "network") break;
      }
    }
    if (created) useCalendarStore.getState().bumpRevision();
    await get().load();
    return { created, wanted: missing.length, error };
  },

  rename: async (id, name) => {
    // A standard type is never renamed (the pickers don't offer it; this keeps a stray call out too).
    const current = get().types.find((t) => t.id === id);
    if (current && isStandardType(current)) throw new CalendarWriteError("forbidden", "A standard type can't be renamed.");
    try {
      const type = await calendarToolboxService.renameType(id, name);
      set((s) => ({ types: sortTypes(s.types.map((t) => (t.id === id ? type : t))) }));
      useCalendarStore.getState().bumpRevision();
      return type;
    } catch (err) {
      // Someone else deleted it meanwhile: show the list as it is now.
      if (err instanceof CalendarWriteError && err.kind === "notFound") void get().load();
      throw err;
    }
  },

  remove: async (id) => {
    const current = get().types.find((t) => t.id === id);
    if (current && isStandardType(current)) throw new CalendarWriteError("forbidden", "A standard type can't be deleted.");
    try {
      await calendarToolboxService.deleteType(id);
      set((s) => ({ types: s.types.filter((t) => t.id !== id) }));
      useCalendarStore.getState().bumpRevision();
    } catch (err) {
      if (err instanceof CalendarWriteError && err.kind === "notFound") void get().load();
      throw err;
    }
  },
}));
