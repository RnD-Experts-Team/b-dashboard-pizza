# Cleaning Chart — December 2026 update: how to test it

_Last updated: 2026-12-03_

What this covers: the six features from `FRONTEND_GUIDE_UPDATES_2026-12.md` (proof rule per task, photo **and** video upload, background-compressed media, feedback to the store manager, deadlines / "Done late", settings + storage), plus the polish pass that followed (faster attachment loading, Due-list layout, upload dialog safety).

Run these in order — each section assumes the one before it created its data. A full pass takes about 40 minutes with a real backend.

## 0. Before you start

**Accounts you need** (different roles see different things, so testing with only a super admin hides bugs):

| Account | Why |
|---|---|
| Cleaning specialist / auditor | Task form, settings dialog, feedback **compose**, grading |
| Store manager of one store | Feedback **inbox**, Due list, completing tasks |
| A user with no cleaning rules | The "No access" states |

**Stores:** one test store where you can create tasks freely. A second store is only needed for §7 (store switching).

**Files to have ready:**

- 2–3 normal photos (JPG/PNG, a few MB each)
- one short video (under the limit, ~10–20 s)
- one video **longer** than the "Longest video" setting (default 120 s)
- one file **larger** than the "Largest upload" setting (default 200 MB) — a dummy video is fine
- a screenshot you can paste with Ctrl+V

**Browser:** Chrome with DevTools → Network tab open. Use "Slow 4G" throttling for §3 and §4 — it is what makes loading problems visible.

**Language:** run the whole pass once in English, then repeat §3, §6, §7 and §8 in Arabic (RTL).

**Mark each step ✅ / ❌ and write the task name next to any ❌.**

---

## 1. Task form — proof rule and deadline

Cleaning Chart → **Tasks** → **Create task**.

1. Open the form. Under **Completion rules** you should see two **dropdowns** side by side (stacked on a phone), not rows of big cards:
   - **Proof on completion**: Auto / Required / Not needed. **Auto is selected.**
   - **Finish by**: No deadline / By a time.
   - Open each: the list drops **below** the field — the field's title stays readable above it — and every option shows what it means in a second line. With the list closed, the meaning of the current choice stays under the field. **Frequency** (under **Schedule**) works the same way, next to **Repeat every**.
2. Set frequency to **Hourly**. The **Finish by** control must disappear (hourly tasks have no deadline). Switch back to Daily — it returns.
3. Daily task, **Finish by → By a time**, leave the time empty, fill the other fields, press **Create task**.
   - ✅ An error appears **under the time field** ("Pick a deadline time, or choose "No deadline"."), the cursor jumps into the time field, and the task is **not** created.
   - Switch to **No deadline** and back to **By a time** — the error is gone.
4. Enter a time (e.g. 10:00) and create the task. Hint text under the time changes with the frequency (daily / weekly / monthly wording).
5. Create three more tasks: one **Required**, one **Not needed**, one **Auto** on a weekly frequency. Open each from the list and check the detail sheet says **Proof required** or **Proof not needed** — Auto on weekly must become **Proof required**; Auto on hourly must become **not needed**.
6. Click **Create task** twice quickly — only **one** task may be created.
7. **Edit** a task. The proof control must show the task's real value — there is **no Auto** option on edit.
8. In Edit, change only the frequency (e.g. daily → weekly) and save. Re-open it: the proof value must not have changed behind your back.
9. In Edit, switch **By a time** → **No deadline**, save, re-open: no deadline is shown.

## 2. Completing a task with proof (upload dialog)

Cleaning Chart → **Due Today**. Use the **Required** task from §1.

1. Press **Complete**. The dialog says "…attach a photo or video." Pick employees.
2. With **no file** chosen, the **Complete** button must stay **disabled** (it also needs at least one employee). It enables as soon as there is one employee and one file.
3. Add a photo with **Choose photo**, then paste a screenshot with **Ctrl+V** ("Image pasted."). Add files until you reach **15** — the picker then says "Up to 15 files" and a 16th is refused with a warning toast.
4. Add a **video** (under the limit). It appears as a tile.
5. Add a video **longer** than the limit and a file **larger** than the limit.
   - When the limits are known (the small grey line under the picker shows them: "Up to 200 MB per file · videos up to 2:00"), each file is refused **immediately** with a toast naming the file.
   - A role that cannot read the settings sees no limits line; then the **server** refuses on submit and the dialog shows the plain-language message ("The file is too large for the server to accept…").
   - Either way nothing is silently trimmed.
6. Remove a file with its **×**; **Replace** swaps one.
   - **Preview before sending:** click any chosen tile (the line under the picker says "Tap a file to look at it before sending"). A viewer opens with the photo full size, or the video with controls, the file name and size underneath, and **← / →** (or the arrows) across everything chosen so far; **Esc** closes it and the Complete dialog is still there with your files and note intact. A photo this browser cannot draw (e.g. an iPhone HEIC) or a video it cannot play shows "This browser can't show a preview of this file. It will still be sent exactly as it is." — and that file still uploads normally. The preview works while the upload runs too.
7. Submit with the throttled network. Watch the button:
   - ✅ It shows **Uploading… N%** moving upward, then **Saving…**.
   - ✅ While uploading, the dialog **cannot be closed** by Esc, the backdrop or ✕, and the form fields are locked.
   - ✅ A **Cancel upload** button is available.
8. Start another upload and press **Cancel upload**. Expected: toast "Upload cancelled. Nothing was saved.", the dialog returns to editable with your files still selected, and the task is **not** marked done.
9. DevTools → Network → set **Offline** mid-upload. Expected: a plain-language message ("The connection dropped… check the task list before trying again") — not a raw error code. Go back online and check the task list before retrying (it may or may not have saved; the message says so).
10. Complete the task for real. Expected: toast "marked as done", dialog closes, the row moves to **Done**.
11. Complete a **Not needed** task with **no file**: must succeed.

## 3. Media states — the "attachments take time to load" fix

This is the most important section. After §2 step 10 the upload is still being compressed on the server.

> **Where the proof tiles live now.** The **Due Today** list no longer draws thumbnails: a task with files shows a small **📎 "N attachments"** chip under its name, and the chip opens the **History** drawer (§6) where the previews, polling and "Check again" live. So steps 1–10 below are checked in the **History drawer** (open it from the chip or the History button). The list itself must not move, flicker or poll while proof is processing. The grade dialog (§8) and the completion dialog's picker still show tiles.

1. Right after completing, open the task's **History** drawer (the **📎 N attachments** chip). Look at the proof tiles (64 px, with the video's length on them). Expected, within the first second or two:
   - **A photo** shows the **original picture immediately**, with a small "optimizing" badge — not an empty spinner.
   - **A video** whose original is already saved shows **its first frame** with a play button and the same badge — you can review it **right now**, without waiting for the compression.
   - A file the server has not stored yet shows a dashed tile with a soft pulse, its length (e.g. `0:59`) and **Processing…**; hover it for the file size.
2. **Do not refresh.** Within ~10–60 seconds the tiles must turn into the final thumbnail / video poster **by themselves**. Network tab (drawer open): you should see the task's history re-requested every 2–6 seconds at first, slowing to every 6 seconds — never a tight loop.
   - **After 3 minutes** of waiting the animation must **stop**: tiles go still with an hourglass, and the line reads "Taking longer than usual — waiting 4 min so far" with **Check again**. Requests continue, but only **every 30 seconds**.
   - **After 30 minutes** the line becomes "Not processed after 40 min — the server may be stuck" (hover it for "ask support to check that file processing is running"), and requests stop altogether until you press **Check again**.
   - **Reload the page** while something is stuck: the tiles must come back **already still** with the same "waiting N so far" line — they must NOT start spinning "Processing…" again. (The browser remembers when it first saw each file waiting, in `localStorage` key `cleaning.media-first-seen.v1`, for 2 days. A reviewer opening the page for the first time sees the count from that moment, not from the upload.)
   - If a video — or a photo — stays processing for minutes, that is the **server's compression worker**, not the page (see §14, item 6) — the original must still be viewable meanwhile.
3. Click a processing **photo or video** tile: the viewer opens with the original (the video plays) and a note "Original file — a lighter copy is still being prepared." If this browser can't play that original, the viewer says the video "can't be played until it has been prepared" — never "broken".
4. Click a ready tile: the viewer opens with **Loading…** over a blank until the image arrives, then fades in. For a video the poster shows first, then it plays.
5. In the viewer: **← / →** move between files, **Esc** closes, the **Open in a new tab** link works, and the next/previous files are already loaded (no blank flash).
6. Switch to another browser tab for 30 s while something is processing, then come back — it catches up **immediately** (no waiting for the next tick).
7. **Stalled case:** if a file is still processing after 3 minutes (or you stop the queue worker on a test backend), the tiles stop animating and the line says "Taking longer than usual — waiting N so far" with a **Check again** button. Pressing it checks right away (the button spins and is disabled while it checks, at least a moment, so the click never looks ignored) and restarts the fast schedule. If the file finishes later, the tile turns into the final thumbnail by itself without pressing anything.
   - **A new upload next to a stuck one** keeps its own spinner: each file is judged on its own wait, so a fresh photo is never labelled "taking longer than usual" just because an older one is.
8. **Broken file:** with DevTools → Network → block the thumbnail URL, the tile must show a broken-image icon, not a blank hole, and the viewer must say "This file couldn't be loaded."
9. **Failed compression:** a media item whose status is `failed` must still show the original and open normally (the originals are kept).
10. **Archived:** an old task whose full-size file was archived shows the preview with an "Archived" hint, or a placeholder if even the preview is gone. The record stays intact.

Repeat step 1–2 in the **Evaluation** grade dialog (§8) — the same tiles live there and must update by themselves too.

## 4. Due list — layout, "Done late", Undo

The Due list is a table on wide screens and cards on narrow ones. It must **never** scroll sideways or cut off the buttons.

1. Resize the browser (or use DevTools device mode) to **1280 px** with the sidebar **open**, then **1024**, **768**, **375**.
   - ✅ **Complete / Undo** and the other action buttons are fully visible at every width.
   - ✅ No horizontal scrollbar on the list.
   - ✅ On phone width each row becomes a card with the actions underneath.
2. Open the task with a deadline from §1. Under its name you should read **Finish by 10:00** (muted).
3. With a task due within the next hour: amber **Due in N min**, counting down each minute.
4. Complete a deadline task **after** its deadline (adjust the time in Edit, or use a task whose deadline has passed). Expected:
   - The row shows the amber **Done late** pill and "Finished after the deadline" — **not red**.
   - It shows **Undo** (not **Complete**) like any finished task, and **counts as done** in Manager Hub.
5. Press **Undo** on that task and confirm in the dialog. It returns to pending/overdue; the **📎 N attachments** chip disappears from the row.
6. A weekly task's deadline must read like **Finish by Mon, Dec 7, 10:00** — the last day of the accounting week plus the configured time, **in the store's time, not converted to yours**. Compare with someone in another time zone, or change your computer's zone: the text must not change.
7. Hourly tasks never show a deadline.
8. **Colour is calm.** A normal waiting task is plain **grey** (no yellow), **Done** and **Pass** have only a small green bar with white text, **Done late** only a small amber bar, and **red text appears only on Overdue / Fail**. "Waiting — not due yet" under a row is plain muted text, and "Finish by 10:00" / "Due in N min" are muted or bold white — never amber. A long list should read as mostly grey with the few overdue rows standing out.
9. A task with proof shows the chip ("1 attachment", "3 attachments") under its name — **no thumbnails in the table**. Click it: the **History** drawer opens with the previews. A task with no files shows no chip.
10. **A graded task is obvious (auditor).** Press the ✓ on a finished task: the ✓ button turns **green** (soft green fill, green tick) and stays green after a reload; press ✗ on another: its ✗ turns **red**. Pressing the same button again clears the grade. Un-graded tasks keep both buttons plain grey.
11. **Graded → Evaluation link.** Once a task has a grade, a small **View in Evaluation** link (grid icon) appears to the left of the ✓ / ✗ buttons. Click it on:
    - a **daily / hourly** task → the **Evaluation** tab opens on **Date · the day shown in the Due list**;
    - a **weekly / monthly** task → it opens on **Week · the accounting week containing that day**.
    
    ✅ While the grid loads you see the skeleton (never the previous period's grid), then the store's row is already **expanded**, the page scrolls to the task and it shows a soft **ring for about 2.5 s**, with the same grade (P / F) you gave. ✅ Opening the Evaluation tab by hand afterwards does **not** re-highlight anything. ✅ A user without the Evaluation tab sees no link.
    - Why this matters: a daily grade lives in that day's period, so it is **not** on the Evaluation tab's default week view — the link is what takes you to it.

## 5. Task row actions

1. On a task row press the speech-bubble button (**Send feedback to the store manager**) — it opens the compose dialog with that task fixed (see §7).
2. The **History** button opens the drawer (§6).
3. Tooltips and `aria-label`s are present on icon-only buttons (hover, and check with a screen reader or the accessibility tree).

## 6. History drawer

Open **History** on a task that has been completed at least once.

1. A timeline, newest first, one card per period with a coloured dot: green done, amber done-late / pending, red overdue.
2. A done entry shows who did it, **"Completed Dec 3, 2026 2:15 PM"**, the note, and proof tiles. The date must render in Safari too (no blank).
3. A **done late** entry shows the amber **Done late** pill and the deadline line.
4. A **pending** entry says "Not completed yet — this period is still open." (not "was not completed in time"); an **overdue** one says "not completed in time".
5. Right after completing a task, open History: processing proof turns into thumbnails by itself, with no flicker and no reset of the scroll position.
6. Block the network (Offline) and re-open the drawer: a red message with a **Try again** button; go online, press it — history loads.
7. Close and re-open quickly several times — no stale data from the previous task appears.

## 7. Feedback to the store manager

### 7a. Writing (auditor)

Cleaning Chart → **Feedback** tab (visible to the specialist and to store managers).

1. You see the same flat toolbar as the other tabs (the store picker at its natural width on the start side, the refresh button at the end — it must look identical to Due Today's), then a **Write to the store manager** card and (if you may also read) a **Messages** card. Someone who may do both sees them **side by side from 1024 px** (write on the start side; the write card stays in view while the list scrolls) and stacked below that; one half alone is a single column — a **store manager (read only) gets the full page width**, an auditor (write only) a compact card. The Messages header carries the **All / Unread** switch.
2. Leave the message empty: **Send feedback** is disabled. Type text: it enables; the counter shows `n / max`, turning amber near the limit; you cannot type past the limit.
3. **About** lists that store's tasks; pick one, plus try **General**.
4. Press **Send feedback** (or **Ctrl+Enter**).
   - ✅ Button shows a spinner and the box is disabled while sending.
   - ✅ Toast "Feedback sent to the store manager."
   - ✅ The box clears, **the cursor is back in the box** so you can type the next message.
5. Force a failure (Offline). Expected: an error toast, **your text is kept**, the cursor returns to the box, Send works again once you are online.
6. From the Due list, the per-row speech-bubble opens the **same composer in a dialog** with "About: <task>" fixed. Send and Cancel both close it. Two composers on screen at the same time must not share fields (each label focuses its own box).

### 7b. Reading (store manager)

Log in as the manager of the store you just wrote to.

1. The **Feedback** tab label shows a **red unread count**, even while you are on another tab.
2. Open the tab: while it loads you see skeleton rows — **never a flash of "No feedback yet"** before the messages arrive.
3. Messages are grouped under **Today / Yesterday / the date**, one row each with an initials avatar, author, time, the task ("About …" or "General"), and read state. **Unread** is a soft tint with a dot beside the name (no coloured border); your own message says "Not read by the manager yet" and never offers **Mark read**.
4. **Mark read** on one message: it becomes read immediately, the tab badge and the count on the **Unread** switch drop by one, and **do not jump back** a second later (this was a real bug: a slow in-flight refresh used to restore the old count).
5. Click **Unread**: only unread show; **Mark read** now removes the message from the list. When none are left: "You're all caught up".
6. Click **All** again: the read message shows "Read <date>".
7. Disconnect, press **Mark read**: toast "Could not mark it as read.", and the message is **unread again** with the right count.
8. Refresh button: spins while loading; a failed refresh keeps the old list and shows a small red line instead of wiping it.
9. Try the **Unread** filter with the network off: the filter button must go **back to All** (not stay lit over a list that still contains read messages), and an error shows.

### 7c. Store switching and sign-out

1. As a user with several stores, change the **sidebar store**. The Feedback tab must follow it, and the tab badge must describe the same store. The tab's own picker can still look at another store.
2. Sign out and sign in as another user **in the same browser tab**. The previous user's messages and unread counts must **not** appear for the new user, even for a moment.

### 7d. Roles

- Specialist (write only): compose box + note "Your messages go to the store's manager. You don't have access to read this inbox."
- Store manager (read only): inbox, **no** compose box.
- No rights: "No access" state — no blank page.

## 8. Evaluation — grade dialog with proof

Cleaning Chart → **Evaluation**, open a cell/item that has proof.

1. Proof tiles show the same states as §3 (original with badge → final).
2. Leave the dialog open while a file is processing: tiles update **by themselves**, and your typed note / chosen verdict are **not reset** by the update.
3. Open the viewer from the dialog; ← / → and Esc work, and closing it returns to the dialog (not out of it).
4. After saving a grade the grid refreshes without a full-page reload.

## 9. Settings dialog (gear icon)

Visible only to the cleaning specialist.

1. Press the gear. A spinner shows, then **four tabs**: Scoring, Media, Storage, Deadlines.
2. Change a number on **Media**. A small **blue dot** appears on that tab's label (unsaved). **Save** enables.
3. Type something invalid (e.g. 0 or a decimal where a whole number is required). A **red dot** appears on that tab, the message appears under the field, and **Save** is disabled with "Fix the highlighted fields to save."
4. **Storage:** set "Delete the preview after" to a number **smaller** than the archive days → "Must be 0 (never) or at least the archive days." Set it to `0` → allowed (never delete). Any value above `0` shows the note "This deletes files for good" with the number of days.
5. **Deadlines:** untick **A late task still counts as done** → the warning "This changes the scores stores see" appears. Set **Default deadline time**; **Clear** empties it.
6. Save. Toast "Settings saved." Dots disappear. Now open **Create task**: the default deadline time is pre-filled, and the **Largest upload** / **Longest video** limits show next to the file picker **without reloading the page**.
7. Turn **Allow task deadlines** off and save: the **Finish by** control must disappear from the task form and the deadline text from the Due list.
8. **Reopen test:** change a field but **don't save**, press **Close**, press the gear again. Expected: a spinner, then the **saved** values — your unsaved edit is gone and nothing stale is shown.
9. With unsaved edits, click the **dark backdrop** outside the dialog: it must **not** close. **Esc** and **Close** still close it.
10. Make the settings request fail (Offline, then press the gear): the dialog shows "Could not load the settings." with a **Try again** button; going online and pressing it loads the form.
11. A server-side rejection (422) is shown **under the field** it concerns, and editing that field clears the message.
12. **Storage in use** panel (Storage tab): total files, videos, space used, space saved by compression (with %), archived / deleted / processing / failed counts, per-source split, "Next nightly sweep" and how many files would be archived now. The refresh icon reloads it; after you **Save**, it refreshes automatically. A user without the usage permission sees a short "no access" line or no panel — never a broken one.

## 10. Manager Hub

Manager Hub (`/dashboard/due-keys`).

1. A **done late** task counts under **Done**, never under **Missing**, and is not coloured red.
2. Open a weekly task's detail: **Deadline** reads like `Mon, Dec 7 · 10:00`, not just `10:00`.
3. Proof tiles in the detail dialog behave like §3.
4. The **Complete** action opens the same completion flow and refetches the hub afterward.

## 11. Arabic (RTL) pass

Switch language to Arabic and repeat §3, §6, §7 and §9 quickly.

- ✅ Arrows in the viewer, the send icon and tab dots are mirrored correctly.
- ✅ No English left in dialogs, toasts, errors or empty states (including the new "Try again", "Not completed yet", settings load error).
- ✅ Numbers and times (10:00, 14, 200 MB) keep their order inside Arabic sentences.
- ✅ Nothing is cut off at the left/right edge; the Feedback toast and the settings tab dots sit on the correct side.

## 12. Phone width (375 px)

- Due list as cards, all actions visible, proof tiles wrap (never overflow).
- Complete dialog scrolls inside itself when the file list is long; Cancel upload stays reachable.
- Viewer fits the screen; swipe/arrow buttons reachable.
- Settings dialog scrolls; the four tabs stay readable.
- Feedback compose box and inbox fit without sideways scroll.

## 13. Network-tab checks (no leaks)

| Check | Expected |
|---|---|
| Due-list polling while processing | Gaps of ~2, 2, 3, 3, 4, 5 s, then every 6 s until 3 minutes; then every **30 s** (tiles go still); **stops** after 30 minutes, or the moment nothing is processing. Measured from when the browser FIRST SAW the file waiting, so a reload does not restart the fast phase |
| "Check again" | One request at once, then the fast schedule again |
| Polling in a background tab | Paused; one immediate refresh on return |
| Polling after leaving the page | Stops (no requests after navigating away) |
| Create task | **POST** is sent **once** (no automatic retry) |
| Upload | One `multipart/form-data` request with the **original** files (no browser-side compression), no retry, up to 10 minutes allowed |
| Feedback send | **POST** once, no retry |
| Feedback badge | One small request (`limit=1`) per store change / tab return — not a loop |
| Settings | `GET` on open, `PUT` only with the **changed** keys |

## 14. What was NOT verified (read this before you sign off)

These could not be proven from the code and need your eyes on a real backend:

1. **Interactive behaviour in a hydrated browser.** The in-app preview pane did not hydrate the page during the first pass, so most of it was measured from the static CSS and the polling logic was tested in a Node harness (16/16 cases pass). The attachment tiles and viewer were afterwards exercised in the pane with generated media (first frame of a video, calm/stalled tile, unloadable original, viewer playing an original). The full flows in §2–§9 against the real backend are still the first real run.
2. **`due_at` format with a time zone offset.** The Due list never converts it (by design), but if the backend ever sends a zone-less string, only the label would be affected — worth a glance in §4 step 6.
3. **Roles beyond super admin.** The access rules (`PUT /cleaning/settings`, `GET /cleaning/media/usage`, `GET|POST /cleaning/stores/*/feedback`) are checked against the live permission registry on the front end, but a real store manager and a real specialist account must be used for §7 and §9.
4. **Real-size media.** The 200 MB / 120 s limits come from the backend settings; the 10-minute upload timeout and the "taking longer than usual" state after 3 minutes of processing need a genuine large video to see.
5. **Edit-task description clearing** (pre-existing): clearing the description in Edit may not send the removal. Not part of this update, not changed.
6. **Files that never finish compressing — a BACKEND problem, measured on qatesting.** On 2026-12-03 a task completed at ~11:08 with 2 photos and a 59 s video was read back hours later (`GET /stores/11/tasks/54/history`): all three items still had `status: "pending"`, `thumbnail_url`, `duration_seconds`, `width` and `height` all `null` — i.e. the backend never even started on them (`pending` = queued, `processing` = a worker picked it up). Photos stuck too means it is not ffmpeg/video-specific: the **queue worker is not running** on that server (or jobs are dying). The page can only wait and keep the proof reviewable. Ask the backend developer to check: the queue worker process (`queue:work` / Horizon) is running for the media queue, `ffmpeg` is installed, the failed-jobs table for media ids 211–213, and `storage/logs`. The handover says it too: "Video stuck on `pending` — the compression worker is not running."
7. **Whether the server sends `url` while a file is still `pending`.** Confirmed on qatesting: it does (`/storage/cleaning/<random>.jpg|png|mp4`), and `/cleaning-storage/…` serves it (200, and 206 for a video Range request), so originals are reviewable while processing. If another backend does not send it, you get the calm processing tile instead (still correct, just not reviewable until ready).
8. **"Waiting N so far" is measured from the first time THIS browser saw the file waiting**, not from the upload — the API gives no reliable upload time (`done_at` is the store's wall clock stamped `+00:00`). For the person who uploaded, the two are the same moment; for a reviewer opening the page much later the number is a lower bound ("so far"). Clearing site data resets it.
9. **The new routes have NO pizzasys auth rules on testing — so a cleaning specialist (not a super admin) does not see the Feedback tab or the Storage usage panel.** Checked 2026-12-03 against the live rule list (`GET /auth/general-overview`, 654 rules): the cleaning rules cover tasks, evaluations, inspection items, reports, periods, settings, the Due/Done/History routes and the calendar feed — and nothing for `GET|POST /cleaning/stores/{store}/feedback`, `POST /cleaning/feedback/{id}/read` or `GET /cleaning/media/usage`. The page follows the rules (no rule = default deny, exactly as the server resolver does), and a super admin bypasses rules, which is why the tab shows for them and for the developer's token. Ask the backend developer to register these rules in pizzasys (copy the shape of the live Due/History rules: service `QA`, active, priority 1, `permissions_any: ["cleaning specialist"]`, `store_allows_empty: false`):
   - `GET  #^/cleaning/stores/[^/]+/feedback$#` — `scoped` (the Store Manager reads their own store's inbox; the specialist reads any store)
   - `POST #^/cleaning/stores/[^/]+/feedback$#` — `scoped`, the specialist (auditor) writes
   - `POST #^/cleaning/feedback/[^/]+/read$#` — the Store Manager marks a message read (the page sends the message's store in `X-Store-Id`)
   - `GET  #^/cleaning/media/usage$#` — `none`, specialist only (the Settings → Storage panel)

   If a specialist holds `cleaning specialist` only GLOBALLY (not at each store), a `scoped` rule denies them at every store — then also list the specialist's global role in `roles_any` (the way the Screens/Data rules list "Department Viewer"). After the rules exist, sign in as a specialist and a store manager: the tab, compose box and inbox must appear with no frontend change. **Interim page behaviour (user-requested 2026-12-03):** while no rule exists for `POST /cleaning/stores/*/feedback`, a cleaning specialist (holds `cleaning specialist` globally) is shown the Feedback tab with the compose box and the line "You don't have access to read this inbox" — the inbox, the unread badge and the Storage usage panel stay hidden. Sending may be refused by the server until the rules exist (an error toast with the server's message). Once the rules exist this fallback switches itself off and the rules decide.

Anything that fails: note the task name, the role you were logged in as, the browser/width, and the request that failed in the Network tab.
