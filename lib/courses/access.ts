/**
 * Who sees what in Courses. Source: the backend team's COURSES_PERMISSIONS.md
 * (checked against pizzasys + Toolbox on 2026-12-14); the table is in
 * docs/COURSES.md §1.
 *
 * Two permissions, one role, and every name is used EXACTLY as the backend
 * seeds it (lower case, with spaces):
 *
 *   manage courses       build courses and lessons, upload videos, assign people,
 *                        manage one person's enrollment
 *   view course reports  course reports, the Excel export, one person's history
 *   Training Manager     the role that holds both
 *
 * Both permissions are GLOBAL. They count only when given to the user directly
 * (or through a role given directly), never "for a store": a role held only at a
 * store does not open the course screens even if it holds `manage courses`. So
 * the check reads the global grants and nothing else. It must NOT read
 * `allPermissions` (it mixes in store permissions) or a store's
 * `effectivePermissions`: a menu built from those would answer 403.
 *
 * Learners need no permission and no role: any signed-in user opens the courses
 * assigned to them and the public ones, so "My courses" and the sidebar item are
 * always there, and the "Course library" whenever the server has one.
 */

export const MANAGE_COURSES_PERMISSION = "manage courses";
export const VIEW_COURSE_REPORTS_PERMISSION = "view course reports";
export const TRAINING_MANAGER_ROLE = "Training Manager";
export const SUPER_ADMIN_ROLE = "super-admin";

/** The tabs of the Courses home page, in order. */
export const COURSES_TABS = ["learn", "library", "manage", "reports", "people"] as const;
export type CoursesTab = (typeof COURSES_TABS)[number];
export const DEFAULT_COURSES_TAB: CoursesTab = "learn";

export function parseCoursesTab(raw: string | null | undefined): CoursesTab | null {
  return (COURSES_TABS as readonly string[]).includes(raw ?? "") ? (raw as CoursesTab) : null;
}

export interface CoursesAccess {
  /** Always true: every signed-in user has their own courses. */
  canLearn: boolean;
  /** `manage courses`: the Manage tab, the editor, uploads, assigning. */
  canManage: boolean;
  /** `view course reports`: the Reports tab, a course report, the export. */
  canReport: boolean;
  /** `view course reports`: the People tab (one person's history). */
  canSearchPeople: boolean;
  /** `manage courses`: move a due date, grant an attempt, unassign. */
  canManageEnrollments: boolean;
}

/**
 * What a user may do in Courses, from the GLOBAL grants only: the names in
 * `globalPermissions` (given directly + from roles given directly) and the names
 * of the global roles. A super-admin passes everything.
 */
export function coursesAccessFor(
  globalPermissions: ReadonlySet<string>,
  globalRoleNames: readonly string[],
): CoursesAccess {
  const isSuperAdmin = globalRoleNames.includes(SUPER_ADMIN_ROLE);
  const can = (permission: string) => isSuperAdmin || globalPermissions.has(permission);
  const canManage = can(MANAGE_COURSES_PERMISSION);
  const canReport = can(VIEW_COURSE_REPORTS_PERMISSION);
  return {
    canLearn: true,
    canManage,
    canReport,
    canSearchPeople: canReport,
    canManageEnrollments: canManage,
  };
}

/**
 * Which tabs a user may open. `learn` is always there; `library` is for everyone
 * too, once the server has one (`library`).
 */
export function visibleTabs(access: CoursesAccess, { library }: { library: boolean }): CoursesTab[] {
  return COURSES_TABS.filter((tab) => {
    if (tab === "learn") return true;
    if (tab === "library") return library;
    if (tab === "manage") return access.canManage;
    if (tab === "reports") return access.canReport;
    return access.canSearchPeople;
  });
}
