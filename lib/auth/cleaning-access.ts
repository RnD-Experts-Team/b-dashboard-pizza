import type { CanAccessParams } from "./can-access";
import { STORE_MANAGER_ROLE } from "./roles";

/**
 * Access rules for the Cleaning Chart page's tabs, defined one tab at a time
 * as the corresponding backend Auth Rules are set up. A tab with no entry
 * here is fail-open (visible to everyone) — matches the sidebar's default
 * behavior for pages that don't have rules configured yet.
 */
export type CleaningTabId = "due" | "tasks" | "evaluation" | "reports" | "my-store" | "feedback";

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
    rolesAny: [STORE_MANAGER_ROLE],
    requirements: (storeId) => [
      { service: "QA", method: "GET", path: "/cleaning/stores/*/feedback", storeId },
      { service: "QA", method: "POST", path: "/cleaning/stores/*/feedback", storeId },
    ],
  },
};

/**
 * INTERIM (2026-12-03): the Dec 2026 feedback routes have no pizzasys auth rule
 * on the backend yet, so `canAccessRoute` answers "no" to everyone but a super
 * admin and the cleaning specialist (the auditor who WRITES feedback) would never
 * see the Feedback tab. Until a rule for `POST /cleaning/stores/{store}/feedback`
 * exists, a cleaning specialist is offered the tab and the compose box anyway and
 * the SERVER decides — a refusal shows as an error toast on Send. The moment a
 * rule exists this stops applying and the rules alone decide, so it can stay in
 * place (or be deleted) without a coordinated release.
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
