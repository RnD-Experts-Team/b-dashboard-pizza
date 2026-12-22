import type { CanAccessParams } from "./can-access";
import { CLEANING_SPECIALIST_ROLE, STORE_MANAGER_ROLE } from "./roles";

/**
 * Access rules for the Cleaning Chart page's tabs and actions.
 *
 * ONE permission sits behind every cleaning endpoint — `cleaning specialist`
 * (backend guide 2026-12-14, `docs/CLEANING-ACCESS.md` for the full matrix):
 *
 *  - Store Manager       holds it PER STORE  → the store-scoped screens (Due, Assign,
 *                        Feedback, My Store) and every action on them.
 *  - Cleaning Specialist holds it GLOBALLY   → everything above for every store, plus
 *                        the company-wide screens (Tasks, Evaluation, Reports, Settings,
 *                        storage usage).
 *  - Super admin         bypasses every rule (`canAccessRoute`).
 *  - Employees           are refused by the server on all of it; no screen for them.
 *
 * The store-scoped tabs are also offered BY ROLE NAME (Store Manager / Cleaning
 * Specialist) so that, if a rule has not been seeded yet, the tab can say "no
 * access yet" instead of vanishing — the server stays the authority and a 403 is
 * shown as such. A tab with no entry here is fail-open (visible to everyone).
 */
export type CleaningTabId =
  | "due"
  | "assign"
  | "tasks"
  | "evaluation"
  | "reports"
  | "my-store"
  | "feedback";

interface CleaningTabRule {
  /** Any ONE of these route checks (via canAccessRoute) grants access. */
  requirements: (storeId?: string) => CanAccessParams[];
  /** Roles that always see this tab, regardless of the permission rules above. */
  rolesAny?: string[];
}

export const CLEANING_TAB_RULES: Partial<Record<CleaningTabId, CleaningTabRule>> = {
  // Due Today — Store Manager (own store) + Cleaning Specialist (permission-gated
  // via the backend Auth Rules on the QA service's /cleaning/stores/* routes).
  due: {
    rolesAny: [STORE_MANAGER_ROLE],
    requirements: (storeId) => [
      { service: "QA", method: "GET", path: "/cleaning/stores/*/dates/*/due", storeId },
      { service: "QA", method: "GET", path: "/cleaning/stores/*/due-range", storeId },
      { service: "QA", method: "POST", path: "/cleaning/stores/*/tasks/*/complete", storeId },
      { service: "QA", method: "POST", path: "/cleaning/stores/*/tasks/*/uncomplete", storeId },
      { service: "QA", method: "GET", path: "/cleaning/stores/*/tasks/*/history", storeId },
    ],
  },

  // Assign (13 Dec 2026) — the store manager plans who does which task. Seen by
  // role like Due (so the tab can say "no access yet" if the backend rule is
  // missing instead of vanishing); anyone the rules let read or write a store's
  // assignments sees it too. Advisory only: the plan never gates a button.
  assign: {
    rolesAny: [STORE_MANAGER_ROLE, CLEANING_SPECIALIST_ROLE],
    requirements: (storeId) => [
      { service: "QA", method: "GET", path: "/cleaning/stores/*/assignments", storeId },
      { service: "QA", method: "POST", path: "/cleaning/stores/*/assignments", storeId },
    ],
  },

  // Tasks — unscoped (store_scope_mode: "none"), Cleaning Specialist permission
  // only (no roles_any on the backend rules — super admin bypasses automatically
  // via canAccessRoute).
  tasks: {
    requirements: () => [
      { service: "QA", method: "GET", path: "/cleaning/tasks" },
      { service: "QA", method: "POST", path: "/cleaning/tasks" },
      { service: "QA", method: "GET", path: "/cleaning/tasks/*" },
      { service: "QA", method: "PUT", path: "/cleaning/tasks/*" },
      { service: "QA", method: "DELETE", path: "/cleaning/tasks/*" },
    ],
  },

  // Evaluation — unscoped, Cleaning Specialist permission only.
  evaluation: {
    requirements: () => [
      { service: "QA", method: "GET", path: "/cleaning/evaluations" },
      { service: "QA", method: "POST", path: "/cleaning/evaluations" },
      { service: "QA", method: "POST", path: "/cleaning/evaluations/finalize" },
      { service: "QA", method: "GET", path: "/cleaning/inspection-items" },
      { service: "QA", method: "POST", path: "/cleaning/inspection-items" },
      { service: "QA", method: "DELETE", path: "/cleaning/inspection-items/*" },
    ],
  },

  // Reports — unscoped, Cleaning Specialist permission only.
  reports: {
    requirements: () => [
      { service: "QA", method: "GET", path: "/cleaning/reports/data" },
      { service: "QA", method: "GET", path: "/cleaning/reports/csv" },
    ],
  },

  // My Store — Store Manager's own read-only evaluation results. Needs the
  // backend to allow a store manager to call GET /cleaning/evaluations,
  // store-scoped to their own store (see the handoff note in the plan) — this
  // rolesAny entry makes the tab itself visible regardless of that permission,
  // so the view can show its own "no access yet" state rather than the tab
  // just disappearing.
  "my-store": {
    rolesAny: [STORE_MANAGER_ROLE],
    requirements: (storeId) => [
      { service: "QA", method: "GET", path: "/cleaning/evaluations", storeId },
    ],
  },

  // Feedback (Dec 2026) — the auditor writes to a store's manager, the manager
  // reads it. Both ends live in one tab: a Store Manager (the reader) always
  // sees it — by role, so the tab can explain "no access yet" instead of
  // vanishing if the backend rule isn't set up for them — and anyone the rules
  // let read OR write a store's feedback (the cleaning specialist) sees it too.
  feedback: {
    rolesAny: [STORE_MANAGER_ROLE, CLEANING_SPECIALIST_ROLE],
    requirements: (storeId) => [
      { service: "QA", method: "GET", path: "/cleaning/stores/*/feedback", storeId },
      { service: "QA", method: "POST", path: "/cleaning/stores/*/feedback", storeId },
    ],
  },
};

/**
 * INTERIM (2026-12-03), now normally dormant: the feedback routes had no pizzasys
 * auth rule, so `canAccessRoute` answered "no" to everyone but a super admin and
 * the cleaning specialist (the auditor who WRITES feedback) would never see the
 * Feedback tab. The backend added the rules on 2026-12-14 (`QaAuthRulesSeeder`), so
 * once they are seeded this stops applying by itself (`hasAuthRule` is true) and the
 * rules alone decide. It only matters on an environment where that seeder has not
 * been run yet: there a cleaning specialist is still offered the tab and the compose
 * box, and the SERVER decides — a refusal shows as an error toast on Send.
 *
 * Deliberately NOT extended to reading the inbox or the unread badge: that would
 * fire a 403 on every page open for a request nobody asked for.
 *
 * The specialist is recognised by the permission that gates the Tasks tab (rule
 * `none`, "cleaning specialist" only), the same probe the rest of this file uses
 * instead of hardcoding a role name.
 */
const FEEDBACK_WRITE_ROUTE: CanAccessParams = {
  service: "QA",
  method: "POST",
  path: "/cleaning/stores/*/feedback",
};
const SPECIALIST_PROBE: CanAccessParams = { service: "QA", method: "GET", path: "/cleaning/tasks" };

function specialistOfferedFeedbackUntilRuled(auth: {
  canAccessRoute: (params: CanAccessParams) => boolean;
  hasAuthRule?: (params: CanAccessParams) => boolean;
}): boolean {
  // Callers that can't say whether a rule exists get the strict behaviour.
  if (!auth.hasAuthRule || auth.hasAuthRule(FEEDBACK_WRITE_ROUTE)) return false;
  return auth.canAccessRoute(SPECIALIST_PROBE);
}

/**
 * Plain function (not a hook) so it's safe to call inside .filter()/.map() —
 * callers pass in the auth-store functions they already obtained via useAuthStore().
 */
export function canAccessCleaningTab(
  tabId: CleaningTabId,
  auth: {
    canAccessRoute: (params: CanAccessParams) => boolean;
    hasAnyRole: (roles: string[]) => boolean;
    hasAuthRule?: (params: CanAccessParams) => boolean;
  },
  storeId?: string
): boolean {
  const rule = CLEANING_TAB_RULES[tabId];
  if (!rule) return true;
  if (rule.rolesAny && auth.hasAnyRole(rule.rolesAny)) return true;
  if (rule.requirements(storeId).some((req) => auth.canAccessRoute(req))) return true;
  return tabId === "feedback" && specialistOfferedFeedbackUntilRuled(auth);
}

/**
 * Whether this user may set evaluation verdicts — used by the Due list's
 * Evaluate shortcut, which writes a chart cell without leaving the page.
 *
 * Deliberately checks the POST /evaluations rule only, NOT the whole
 * `evaluation` tab: the tab is reachable by anyone holding any one of its
 * six requirements (including read-only ones), whereas this action writes.
 * A store_manager reaching Due via `rolesAny` therefore does not get it.
 *
 * Passes NO storeId: the backend rule for this route is
 * `store_scope_mode: "none"`, so it is decided on GLOBAL permissions only
 * (`canAccess` ignores a storeId on such rules, as the server does). Store
 * managers holding "cleaning specialist" only at store level don't get it.
 */
export function canEvaluateCleaning(auth: {
  canAccessRoute: (params: CanAccessParams) => boolean;
}): boolean {
  return auth.canAccessRoute({
    service: "QA",
    method: "POST",
    path: "/cleaning/evaluations",
  });
}

/**
 * Whether this user may reopen a finalized evaluation. The migration guide's
 * prose (§8) described this as "Super Admin only", but the backend's actual
 * registered permission for `POST /cleaning/evaluations/reopen` is the same
 * "cleaning specialist" permission that gates the rest of the Evaluation tab
 * — confirmed directly against the live permission registry, not a role
 * restriction at all. Checked as a permission (not a hardcoded role list)
 * specifically so this stays correct regardless of which way that
 * assumption was wrong, the same way `canEvaluateCleaning` mirrors
 * POST /evaluations instead of assuming a role.
 */
export function canReopenCleaningEvaluation(auth: {
  canAccessRoute: (params: CanAccessParams) => boolean;
}): boolean {
  return auth.canAccessRoute({
    service: "QA",
    method: "POST",
    path: "/cleaning/evaluations/reopen",
  });
}

/**
 * Whether this user may change the score formula/shares. Also gated by the
 * "cleaning specialist" permission per the live registry — not Super Admin
 * only, despite guide §9's prose (see `canReopenCleaningEvaluation` above).
 * Still gates the whole Settings dialog (not just the Save button): showing
 * a read-only view of configuration to everyone else who can't save it
 * isn't useful here.
 */
export function canManageCleaningSettings(auth: {
  canAccessRoute: (params: CanAccessParams) => boolean;
}): boolean {
  return auth.canAccessRoute({
    service: "QA",
    method: "PUT",
    path: "/cleaning/settings",
  });
}

/**
 * Whether this user may READ a store's feedback inbox — the Store Manager (by
 * role, mirroring the tab's own visibility) or anyone the rules allow to GET it.
 * The backend stays the authority: this only decides what to offer.
 */
export function canReadCleaningFeedback(
  auth: {
    canAccessRoute: (params: CanAccessParams) => boolean;
    hasAnyRole: (roles: string[]) => boolean;
  },
  storeId?: string
): boolean {
  return (
    auth.hasAnyRole([STORE_MANAGER_ROLE]) ||
    auth.canAccessRoute({ service: "QA", method: "GET", path: "/cleaning/stores/*/feedback", storeId })
  );
}

/**
 * Whether this user may WRITE feedback to a store's manager (the cleaning
 * specialist / auditor). A store manager reading their inbox does not get a
 * compose box just because they can see the tab.
 */
export function canWriteCleaningFeedback(
  auth: {
    canAccessRoute: (params: CanAccessParams) => boolean;
    /** Lets a cleaning specialist write while the backend has no rule yet (see above). */
    hasAuthRule?: (params: CanAccessParams) => boolean;
  },
  storeId?: string
): boolean {
  return (
    auth.canAccessRoute({ ...FEEDBACK_WRITE_ROUTE, storeId }) ||
    specialistOfferedFeedbackUntilRuled(auth)
  );
}

/**
 * Whether this user may read the storage-usage panel in the Settings dialog
 * (`GET /cleaning/media/usage`). Probed separately from changing settings:
 * someone who may edit settings isn't guaranteed this read, and a panel that
 * can only ever answer 403 is better left out than shown.
 */
export function canViewCleaningMediaUsage(auth: {
  canAccessRoute: (params: CanAccessParams) => boolean;
}): boolean {
  return auth.canAccessRoute({
    service: "QA",
    method: "GET",
    path: "/cleaning/media/usage",
  });
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Store-scoped ACTIONS (13 Dec 2026 endpoints)                              */
/* ────────────────────────────────────────────────────────────────────────── */

interface CleaningActionAuth {
  canAccessRoute: (params: CanAccessParams) => boolean;
  hasAnyRole: (roles: string[]) => boolean;
}

/** The roles that always see (and are offered) the store-scoped actions. */
const STORE_ACTION_ROLES = [STORE_MANAGER_ROLE, CLEANING_SPECIALIST_ROLE];

/**
 * Whether the user may do `method path` for `storeId`. The store goes in the
 * probe because Store Manager holds the permission only at that store. A role
 * that always works these screens (Store Manager / Cleaning Specialist) is
 * offered the action even before its rule is seeded; the server answers 403 if
 * it disagrees, and every caller shows that as "no access to this store".
 */
function canActInStore(
  auth: CleaningActionAuth,
  method: string,
  path: string,
  storeId?: string
): boolean {
  return (
    auth.canAccessRoute({ service: "QA", method, path, storeId }) ||
    auth.hasAnyRole(STORE_ACTION_ROLES)
  );
}

/** "Can't do" — `POST /cleaning/stores/{store}/tasks/{task}/not-done`. */
export function canDeclareCleaningNotDone(auth: CleaningActionAuth, storeId?: string): boolean {
  return canActInStore(auth, "POST", "/cleaning/stores/*/tasks/*/not-done", storeId);
}

/**
 * Opening a task from a Due row — `GET /cleaning/stores/{store}/tasks/{task}`
 * (17 Dec 2026). No new permission: the same `cleaning specialist` held per store
 * that lets a manager press Complete. Decides only whether the task NAME is
 * offered as a button; the server answers 404 for a task that does not run at the
 * store and 403 when the store itself is not theirs.
 */
export function canViewCleaningStoreTask(auth: CleaningActionAuth, storeId?: string): boolean {
  return canActInStore(auth, "GET", "/cleaning/stores/*/tasks/*", storeId);
}

/** Assign tab — Save / Clear all: `POST /cleaning/stores/{store}/assignments`. */
export function canWriteCleaningAssignments(auth: CleaningActionAuth, storeId?: string): boolean {
  return canActInStore(auth, "POST", "/cleaning/stores/*/assignments", storeId);
}
