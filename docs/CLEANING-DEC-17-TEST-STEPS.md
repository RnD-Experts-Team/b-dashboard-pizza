# Cleaning Chart — 17 Dec 2026 update: manual test steps

_Last updated: 2026-12-17_

Covers `FRONTEND_GUIDE_UPDATES_2026-12-17_task-link-and-details.md`: a task's **reference link** and
the **task panel** opened from a Due row. Everything in sections 1–4 was browser-checked on fake
HTTP (English, Arabic RTL, 375 px). Section 5 is what is still unchecked — do it on the testing
environment.

Sign in as a **Cleaning Specialist** / super admin for sections 1–2 (Tasks tab), and as a **Store
Manager** for sections 3–4.

## 1. Link on a task (Tasks tab)

1. **New task** → under Description there is **Reference link** with the hint
   "http:// or https:// only — an SOP page or a how-to video." The input is left-to-right, also in Arabic.
2. Type `sop.example.com`, Create → the message is under the field ("Start the link with http:// or
   https://"), the cursor is in it, nothing is sent. Same for `ftp://x.io` and `javascript:alert(1)`.
3. Fill the other required fields with `https://sop.example.com/oven` → the request body carries
   `"link": "https://sop.example.com/oven"`. Leave the field empty → the body has **no** `link` key.
4. **Edit** that task → the field is prefilled. Save without touching it → "Nothing changed", no request.
5. Empty the field, Save → the body is `{ "link": null }` and the link is gone on reload.
6. Change it to a new valid URL → only `link` is in the body.
7. A server `422` on `link` shows **under the field** (no toast) and the dialog stays open.
8. The Tasks list row shows a small 🔗 after the task name (clicking it opens the link, not the detail
   sheet); the detail sheet has a **Reference link** row. A task with no link shows neither.

## 2. Safe rendering

1. Every link opens in a new tab and the anchor has `rel="noopener noreferrer"`.
2. A task whose stored link is not http(s) (e.g. `javascript:alert(1)`, set directly in the
   database) draws **no** button and no link anywhere — Due row, Hub, sheets.

## 3. Reference link on Due and Manager Hub

1. **Due** → a task with a link shows a small **🔗 Guide** chip beside its name (tooltip: "Reference link: opens this task's how-to page in a new tab · host");
   the action buttons on the right do not move. No link → nothing. The Tasks list row has the same chip; Manager Hub rows keep the icon only (tight space).
   Clicking the chip opens the link and never the task panel.
2. Done and "Can't do" rows keep their 🔗.
3. **Manager Hub** (`/dashboard/due-keys`) → a task row shows 🔗 before its status badge. Clicking it
   opens the link and does **not** open the detail. The detail dialog has a **Reference link** block
   under the description.
4. Arabic at 375 px: no sideways overflow; the URL stays left-to-right.

## 4. Task panel from a Due row

1. As a Store Manager, press a task **name** — or **anywhere on the row** (status, period, weight, description…) — on Due → a side panel opens: name, frequency / proof / id
   chips, description, link, frequency ("every N"), weight, starts / ends, **Finish by**, weekday
   chips (1–7 = Mon–Sun), and "Tasks are edited by head office." There is **no** store list.
2. An hourly task shows **Interval** ("Every 3h") and no Finish by; the weight is still shown.
3. `due_time` shows as `22:00` even though the server sends `22:00:00`.
4. A task that does not run at this store (try an id of another store's task) → "This task does not
   run at this store." with **no** Try again button.
5. A store the user does not manage → "You do not have access to this store."
6. Expired session → "Your session has ended" with a **Sign in** button.
7. Any other failure (stop the backend) → the error with **Try again**; it re-runs the request.
8. Network tab: the request is `GET /api/cleaning/stores/{id}/tasks/{task}` with **no** `X-Store-Id`.
9. Tasks tab → a task still opens the **head-office** sheet with the store list and Edit / Delete.

## 5. Real backend — still to check

- The auth rule for `GET /cleaning/stores/*/tasks/*` exists for the **Store Manager** (per store) and
  the Cleaning Specialist (needs `QaAuthRulesSeeder`). Without it the name is still offered (by role)
  and the panel says "You do not have access to this store."
- `link` is present on `GET …/due-range` items and on `GET /cleaning/tasks` rows.
- The real `404` body for a task of another store, and that it is a 404, not a 403.
- Creating / editing with a real over-long (2049) or non-http link returns `422` with the error on
  the `link` key (the form shows it under the field).
- Whether `GET /cleaning/stores/{id}/tasks/{task}` also answers for a Cleaning Specialist who holds
  the permission only globally.

## Known, not changed

- Clearing the **Description** in the task edit form does not clear it (an empty value is dropped from
  the request instead of being sent as `null`). `link` does not share this.
- The Manager Hub's name is not a button for the task panel (the guide only specifies the Due row);
  the floating debrief and the history drawer do not show the link.
