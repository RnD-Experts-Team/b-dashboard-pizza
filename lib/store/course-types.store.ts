import { create } from "zustand";
import { courseTypesService } from "@/lib/api/services/course-types.service";
import { sortCourseTypes } from "@/lib/courses/course-types";
import { parseCourseError, type CourseError } from "@/lib/courses/errors";
import type { CourseType } from "@/types/courses.types";

/**
 * The course Type list, shared by everything that shows it: the course forms'
 * dropdown, the list filter and the "Manage types" dialog, so a type added or
 * renamed in one is there in the other at once. Memory only; every consumer asks
 * again when it mounts (a type may have changed meanwhile).
 */

type Status = "idle" | "loading" | "ready" | "error";

interface CourseTypesState {
  types: CourseType[];
  status: Status;
  error: CourseError | null;
  /** (Re)load. A load already running is joined. The list on screen stays while it refreshes. */
  load: () => Promise<void>;
  add: (name: string) => Promise<CourseType>;
  rename: (id: number, name: string) => Promise<CourseType>;
  remove: (id: number) => Promise<void>;
}

let inFlight: Promise<void> | null = null;

export const useCourseTypesStore = create<CourseTypesState>()((set, get) => ({
  types: [],
  status: "idle",
  error: null,

  load: () => {
    if (inFlight) return inFlight;
    if (!get().types.length) set({ status: "loading", error: null });
    inFlight = courseTypesService
      .list()
      .then((types) => set({ types: sortCourseTypes(types), status: "ready", error: null }))
      .catch((e) => set({ status: "error", error: parseCourseError(e) }))
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  },

  add: async (name) => {
    const type = await courseTypesService.create(name);
    // A deleted name comes back with its old id: replace, never repeat.
    set((s) => ({
      types: sortCourseTypes([...s.types.filter((t) => t.id !== type.id), type]),
      status: "ready",
      error: null,
    }));
    return type;
  },

  rename: async (id, name) => {
    try {
      const type = await courseTypesService.rename(id, name);
      set((s) => ({ types: sortCourseTypes(s.types.map((t) => (t.id === id ? type : t))) }));
      return type;
    } catch (e) {
      // Someone else deleted it meanwhile: show the list as it is now.
      if (parseCourseError(e).code === "NOT_FOUND") void get().load();
      throw e;
    }
  },

  remove: async (id) => {
    try {
      await courseTypesService.remove(id);
      set((s) => ({ types: s.types.filter((t) => t.id !== id) }));
    } catch (e) {
      if (parseCourseError(e).code === "NOT_FOUND") void get().load();
      throw e;
    }
  },
}));
