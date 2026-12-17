# Cleaning Chart — who can do what

_Last updated: 2026-12-17 (sources: backend guides `FRONTEND_GUIDE_UPDATES_2026-12-14_permissions.md`, `FRONTEND_GUIDE_UPDATES_2026-12-17_task-link-and-details.md`)_

## The rule in one line

Every cleaning endpoint is guarded by **one** permission, `cleaning specialist`. No new permission or role exists.

| Who | How they hold it | Reach |
|---|---|---|
| **Store Manager** | **per store** (a store assignment) | the store-scoped screens, for the stores they manage |
| **Cleaning Specialist** (auditor / head office) | **globally** (global role) | the company-wide screens, plus feedback by role name |
| **Super admin** | bypasses every rule (`canAccessRoute`) | everything |
| Employee | refused by the server on all of it | no screen |

Code: `lib/auth/cleaning-access.ts` (tab rules + action helpers) → `useAuthStore().canAccessRoute` → `lib/auth/can-access.ts` (mirror of pizzasys `AuthorizationResolver`). Role names: `lib/auth/roles.ts`.
Rules live in pizzasys `database/seeders/AuthRules/QaAuthRulesSeeder.php` (`php artisan db:seed --class="Database\Seeders\AuthRules\QaAuthRulesSeeder"`, additive). **A 403 on a fresh environment almost always means the seeder was not run there.**

## Pages / tabs (`/dashboard/cleaning-chart`)

| Tab | Store Manager | Cleaning Specialist | Super admin | Decided by |
|---|---|---|---|---|
| Due | yes (own stores) | only if the permission is also held at the store | yes | role `Store Manager` or the scoped due rules |
| Assign | yes (own stores) | yes | yes | role `Store Manager` / `Cleaning Specialist`, or `GET|POST …/assignments` |
| Tasks | no | yes | yes | unscoped `/cleaning/tasks` rules (global permission) |
| Evaluation | no | yes | yes | unscoped `/cleaning/evaluations`, `finalize`, `inspection-items` |
| Reports | no | yes | yes | unscoped `/cleaning/reports/data`, `csv` |
| My Store | yes (own stores) | yes | yes | role `Store Manager` or `GET /cleaning/evaluations` at the store |
| Feedback | yes (read + write) | yes (read + write) | yes | role, or `GET|POST …/feedback` at the store |

The page shows only the tabs the user may see, and falls back to the first visible one.

## Endpoints (BFF route → upstream, permission, where the store comes from)

| BFF route (`app/api/cleaning/**`) | Upstream | Store comes from | Store Manager | Specialist | UI gate |
|---|---|---|---|---|---|
| `POST stores/{id}/tasks/{task}/not-done` | same path | URL | yes | yes | `canDeclareCleaningNotDone` (Can't Do button) |
| `GET stores/{id}/tasks/{task}` | same | URL (no header) | yes | yes | `canViewCleaningStoreTask` (the task name on a Due row opens it; **404** = the task does not run at that store — never 403; the head-office `GET tasks/{task}` is unchanged and still lists the stores) |
| `GET stores/{id}/assignments` | same | URL | yes | yes | Assign tab |
| `POST stores/{id}/assignments` | same | URL | yes | yes | `canWriteCleaningAssignments` (Save / Clear all, ticks) |
| `GET stores/{id}/assignments/csv` | — | — | — | — | not used: the CSV is built in the browser from the draft (a plain link carries no Bearer token) |
| `GET stores/{id}/dates/{d}/due`, `GET …/due-range` | same | URL | yes | yes* | Due tab |
| `POST …/tasks/{t}/complete` / `uncomplete`, `GET …/history` | same | URL | yes | yes* | Due tab |
| `GET stores/{id}/feedback` | same | URL | yes | yes (by role) | `canReadCleaningFeedback` |
| `POST stores/{id}/feedback` | same | URL | yes | yes (by role) | `canWriteCleaningFeedback` |
| `POST feedback/{id}/read` | `/cleaning/feedback/{id}/read` | **`X-Store-Id` header** | yes, with the header | yes (by role) | feedback tab |
| `GET /cleaning/media/usage` | same | none | **no** (head office only) | yes (global) | `canViewCleaningMediaUsage` (Storage panel in Settings) |
| `GET|POST tasks`, `GET|PUT|DELETE tasks/{t}` | same | none | no | yes | Tasks tab |
| `GET|POST evaluations`, `finalize`, `reopen`, `allocations*`, `inspection-items*` | same | none (`GET evaluations` also takes `X-Store-Id` for My Store) | `GET` at own store only | yes | Evaluation / My Store |
| `GET periods` | same | none | read for the pickers | yes | pickers |
| `GET reports/data`, `reports/csv` | same | none | no | yes | Reports tab |
| `GET|PUT settings` | same | none | no | yes | `canManageCleaningSettings` |

\* The guide's table does not list the Due endpoints; they predate it and use the per-store `cleaning specialist` permission. A specialist who holds the permission only globally is not offered Due (the rules are scoped) — verify on testing if the auditor needs it.

### The one endpoint that needs a header

`POST /cleaning/feedback/{id}/read` has no store in its URL or body, so a Store Manager's per-store permission has nothing to match. The client therefore sends **`X-Store-Id: <store code of that message>`**:
`FeedbackTab` → `useCleaningFeedbackStore.markRead(storeId, id, store.code)` → `cleaningService.markFeedbackRead` (puts the code in the header, falls back to the selected store) → the BFF route, whose `getHeaders` validates (`^[a-zA-Z0-9_-]{1,32}$`) and forwards it. The auditor does not need it (the rule lets the role through by name), but it is harmless. The server accepts `X-Store-Id`, `X-Store-Ids`, `X-StoreId`, `X-StoreIds` and, in order, route params → query → body → headers.

`GET /cleaning/evaluations` (My Store) also uses the header — `storeScopedHeaders()` in the service.

## Errors

| Status | Meaning | What the screen does |
|---|---|---|
| 401 | no / expired token, or user not synced | `CleaningErrorState` says "Your session has ended" with a **Sign in** button (never a silent redirect — cleaning uses bare axios on purpose); "not synced" shows a retry-later message |
| 404 | (store task read) the task does not run at this store | "This task does not run at this store." — no Retry |
| 403 | signed in but not allowed for this store | "You do not have access to this store." (Assign load/save, Can't Do dialog); elsewhere the server's message. No retry button on a 403 |
| 422 | validation | field errors (Can't Do `reason_code` / `reason_note` / `state`) |

A 403 on `assignments` or `not-done` almost always means the screen is using a store the user does not manage — check which `store_id` the tab is on before blaming the rules.

## Interim behaviours (frontend, may be removed)

- `specialistOfferedFeedbackUntilRuled` (`cleaning-access.ts`): offered the compose box to a specialist while NO rule exists for `POST /cleaning/stores/*/feedback`. The rules now exist, so this is dormant everywhere the seeder has run.
- Assign / Feedback tabs and the Can't Do / Save actions are also offered **by role name** (Store Manager, Cleaning Specialist) so a not-yet-seeded environment shows "no access to this store" instead of a missing tab. The server stays the authority; if the backend does not let a global-only specialist into the scoped assignments rules, drop `CLEANING_SPECIALIST_ROLE` from `STORE_ACTION_ROLES` and from the `assign` tab rule.

## How this was checked

No test framework exists. A node script transpiles the real `can-access.ts` + `cleaning-access.ts`, loads a rule table copied from the guide, and asks every tab/action for five personas (Store Manager with the permission at one store, Cleaning Specialist with and without store permissions, super admin, employee): 71 checks pass. Not yet checked against a real pizzasys token — sign in as a Store Manager and a Specialist on testing and open every tab.
