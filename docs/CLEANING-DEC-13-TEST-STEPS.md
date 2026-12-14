# Cleaning Chart — 13 Dec 2026 update: manual test steps

_Last updated: 2026-12-13_

Covers the two store-manager features from the backend guide
`FRONTEND_GUIDE_UPDATES_2026-12-13_assignments.md`: **Can't Do** and the **Assign** grid.
Everything below was browser-checked on fake data (English, Arabic RTL, 375 px). The
**Real backend** sections are what is still unchecked — do them on the testing environment.

Sign in as a **Store Manager** (sees Due, Assign, Feedback by role) and, for the
evaluation steps, as a **Cleaning Specialist** / super admin.

## 1. Can't Do

1. Cleaning Chart → **Due Today**. A `pending` or `overdue` row has **Can't do** beside **Complete**.
   A `done` / `done late` / `Can't do` row has **Undo** only.
2. Press **Can't do**. Press **Save** with nothing chosen → "Pick a reason."
3. Choose **Other**, Save with no note → the note is required. The note counter stops at 2000.
4. Choose **Equipment down**, add a note, Save. The row gets an **orange** "Can't do" pill with
   `Equipment down: “note”` under it, and the "Can't do" filter appears with a count.
5. **Undo** on that row → the confirmation says "Remove “Can't do”?" and the row is open again.
6. Complete a task, then try to declare the same one through the API → 422 on `state`;
   the dialog says to press Undo first.
7. **History drawer** on a declared task: orange dot, the reason, "declared at" time.
8. **Manager Hub** (`/dashboard/due-keys`): the declared task is **not** counted as missing, not in
   the 7-day backlog, shows a neutral chip with its reason and has no Complete button.
   The **floating debrief** badge does not count it either.
9. **Evaluation** (specialist): the declared task's cell is unlocked and shows
   "Can't do · reason". Clicking toggles **N/A ↔ Fail** only. N/A accepts the reason (task leaves
   the score); Fail does not.

Real backend: confirm `status: "not_done"` also appears in `due-range` and history, that
`declared_*` reaches the evaluation grid, and the auth rule for `POST …/tasks/*/not-done`
exists for the Store Manager.

## 2. Assign

1. Cleaning Chart → **Assign** (right after Due). It opens on **tomorrow**. Tasks run down, the
   store's active employees across, grouped in bands (Daily / Hourly / Weekly / Monthly). Each
   person's FULL name is written horizontally in their own column (wrapped onto 2–3 lines, never
   rotated or cut) with the number of tasks they hold under it; a big team scrolls **sideways**
   with the task column and the band labels pinned. No vertical scroller inside the grid.
   The filter pills show only the frequencies the store has (Hourly included, so they add up to All).
2. Tasks copied from the previous period show a dashed **Suggested** mark and a banner
   "N tasks were carried over from <date> as a suggestion". Reload: they come back (nothing stored).
3. Tick a cell → "Unsaved changes" appears. Press the next-day arrow → "Discard your changes?".
4. **Save**. The banner and the Suggested marks go away. Reload → the plan is still there.
   (Network: the POST carries the edited tasks **plus** the suggestions that were on screen.)
5. Filter **Weekly**, press **Clear all** → "1 task will be emptied". Confirm, Save → that task
   is empty on reload; the other frequencies are untouched.
6. **Export image**: downloads `cleaning-assignments-<date>.png` — every task, full employee names, ticked boxes, a "Tasks per person" footer.
7. **Export CSV**: header `Cleaning Assignments - <date>`, a blank line, `Task,Frequency,<names>`,
   `X` where assigned, every task listed (not only the filtered ones). A task name starting with
   `=` opens as text, not a formula.
7. As a user without the rule, Save → "You don't have permission…" and the edits stay.

Real backend: confirm the auth rules for `GET|POST …/assignments`, and that
`employees[].id` equals the hiring employee ids the Complete form uses (needed for step 3.3).

## 3. `assigned_to` on Due

1. Plan someone for a task (section 2), then open **Due** for that day. The open row says
   "Assigned: <names>"; a task with nobody planned says "Unassigned". Done and Can't-do rows show neither.
2. Press **Complete** on a planned task → "Who did it?" already has the planned people ticked,
   with "Pre-selected from the assignment — change it if someone else did it." Change the selection:
   the hint goes away. Submit sends exactly what is ticked.
3. A planned person who is no longer an active employee is **not** ticked.
4. Same pre-selection in the **floating debrief** → Cleaning tab → Complete.
5. Nothing is ever blocked by the plan: Complete works for an unplanned task and for someone else.
