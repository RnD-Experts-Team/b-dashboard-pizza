import { COURSES_BASE, request, seg, unwrap } from "@/lib/courses/http";
import type { CourseType } from "@/types/courses.types";

/**
 * The course Type list (Meeting, Training, …) — ToolboxPizza `course-types`,
 * reached through `/api/toolbox/*`. Reading takes `manage courses` OR
 * `view course reports`; add, rename and delete take `manage courses`.
 * Updates are POST. A delete is soft (the courses keep the name) and adding the
 * name again brings the type back. Every failure is a `CourseError`.
 */
export const courseTypesService = {
  /** `GET course-types` — by name. */
  async list(signal?: AbortSignal): Promise<CourseType[]> {
    return unwrap(
      await request<{ data: CourseType[] }>({
        method: "GET",
        url: `${COURSES_BASE}/course-types`,
        signal,
      }),
    );
  },

  /** `POST course-types` — 422 `name` when it already exists (ignoring case). */
  async create(name: string): Promise<CourseType> {
    return unwrap(
      await request<{ data: CourseType }>({
        method: "POST",
        url: `${COURSES_BASE}/course-types`,
        data: { name },
      }),
    );
  },

  /** `POST course-types/{id}` — 422 `name` when another type has the name. */
  async rename(typeId: number, name: string): Promise<CourseType> {
    return unwrap(
      await request<{ data: CourseType }>({
        method: "POST",
        url: `${COURSES_BASE}/course-types/${seg(typeId)}`,
        data: { name },
      }),
    );
  },

  /** `DELETE course-types/{id}` → 204. */
  async remove(typeId: number): Promise<void> {
    await request<void>({
      method: "DELETE",
      url: `${COURSES_BASE}/course-types/${seg(typeId)}`,
    });
  },
};
