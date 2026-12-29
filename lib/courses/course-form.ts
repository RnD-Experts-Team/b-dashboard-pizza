import type { CourseType, UpdateCoursePayload } from "@/types/courses.types";

/**
 * The course form (create and edit): limits from the guide, what a draft may
 * send, and "send only what changed". Pure; no React.
 */

export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 5000;

export interface CourseDraft {
  title: string;
  description: string;
  /** The picked type id; `null` = none. Left out = the form has no type field. */
  courseTypeId?: number | null;
  /** Left out (both) = the form has no public switches. */
  isPublic?: boolean;
  publicInOrder?: boolean;
}

export type CourseFormErrors = Partial<Record<"title" | "description", "required" | "tooLong">>;

/** Client-side checks that mirror the server's, so the message appears before a round trip. */
export function validateCourseDraft(draft: CourseDraft): CourseFormErrors {
  const errors: CourseFormErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = "required";
  else if (title.length > TITLE_MAX) errors.title = "tooLong";
  if (draft.description.trim().length > DESCRIPTION_MAX) errors.description = "tooLong";
  return errors;
}

export interface CourseDraftSource {
  title: string;
  description: string | null;
  cover_url: string | null;
  course_type?: CourseType | null;
  is_public?: boolean;
  public_in_order?: boolean;
}

/**
 * The keys an update must carry: only what differs from the saved course. A new
 * cover wins over "remove cover" (the server ignores `remove_cover` then, so it
 * is not sent). Empty result = nothing to save.
 */
export function changedFields(
  saved: CourseDraftSource,
  draft: CourseDraft,
  cover: { file: File | null; remove: boolean },
): UpdateCoursePayload {
  const payload: UpdateCoursePayload = {};
  const title = draft.title.trim();
  if (title !== saved.title) payload.title = title;
  if (draft.description.trim() !== (saved.description ?? "").trim()) {
    payload.description = draft.description.trim();
  }
  if (draft.courseTypeId !== undefined && draft.courseTypeId !== (saved.course_type?.id ?? null)) {
    payload.course_type_id = draft.courseTypeId;
  }
  if (draft.isPublic !== undefined && draft.isPublic !== (saved.is_public ?? false)) {
    payload.is_public = draft.isPublic;
  }
  if (draft.publicInOrder !== undefined && draft.publicInOrder !== (saved.public_in_order ?? true)) {
    payload.public_in_order = draft.publicInOrder;
  }
  if (cover.file) payload.cover = cover.file;
  else if (cover.remove && saved.cover_url) payload.remove_cover = true;
  return payload;
}

export function hasChanges(payload: UpdateCoursePayload): boolean {
  return Object.keys(payload).length > 0;
}
