# Courses (ToolboxPizza training)

_Last updated: 2026-12-27 (bump this whenever you substantively edit this file)_

Training courses inside the Toolbox group: HQ builds a course out of **video** and **quiz** lessons, publishes it and assigns it with a due date; every assigned person watches and takes the quizzes in order; HQ follows progress in reports.

Source of truth for the API: `COURSES_FRONTEND.md` from the ToolboxPizza team (branch `feat/courses`, current as of 2026-12-07). This file is the **explanation + frontend map**; when the two disagree about the API, the backend guide wins. The guide's reference UI (`ToolboxPizza/docs/courses/test-ui/public/app.js`) is **not in this repo's workspace**, so the upload code printed in guide §6 is our only copy and the player and quiz are built from the written rules.

**Golden rule: the server is the referee.** It enforces lesson order, seeking, playback speed, scoring, attempts, status moves and permissions. The UI shows state, disables what the server would refuse, and explains refusals. It never re-implements a rule (no client-side score, no client-side "is it locked").

---

## 1. How it works

1. A **Training Manager** (HQ) creates a **course** (always a *draft*).
2. They add **lessons** in order — a lesson is a **video** (an MP4) or a **quiz**.
3. They **publish** it, then **assign** it to whole stores, to roles at stores, or to named people, with a due date.
4. Each person gets a notification and finds the course under **My courses**.
5. The learner goes through the lessons **in order**; each *required* lesson must be finished before the next opens. Optional lessons never block.
   - Video: no jumping more than 5 s past what was watched, 1× speed only, **90 %** watched = done.
   - Quiz: pass mark (default 80 %), limited attempts (default 3).
6. When every required lesson is done the course is **completed**; after that the learner may rewatch freely (`free_mode`).
7. HQ follows it in **reports**, can move a due date, grant one extra quiz attempt, unassign someone, and export to Excel.

### Who sees what

Source: the backend team's `COURSES_PERMISSIONS.md` (checked against pizzasys and Toolbox on 2026-12-14). Names are used **exactly as seeded**: lower case, with spaces.

| Who | Permission (pizzasys) | Can |
|---|---|---|
| role `Training Manager` | `manage courses` | build courses/lessons, upload video, assign, manage enrollments |
| role `Training Manager` | `view course reports` | reports, Excel export, a person's history (HQ only) |
| `super-admin` | everything | pizzasys lets it through every rule |
| Any signed-in user | none | their own assigned courses: watch, take quizzes (a store manager is one of these) |

- **Global only.** Both permissions count only when the `Training Manager` role (or the permission) is given to the user **directly**, not for a store. A role held only at a store does not open the course screens, even if it holds `manage courses`. So a store manager sees *My courses* only; they also see the Manage / Reports / People tabs the day HQ gives them `Training Manager` globally.
- `GET courses` and `GET course-audience` accept **either** HQ permission. A course, lesson or upload the caller may not see answers **404, never 403**. The UI hides what a permission doesn't allow; a forbidden call still answers 403.
- A user with **only** `view course reports` opens the course list and the reports, never the editor (`GET courses/{id}` answers 403): the editor URL sends them to that course's report page.

### Vocabulary

| Word | Meaning |
|---|---|
| Course | title, description, cover, status, ordered lessons. Never deleted, only archived. |
| Lesson | one step: `video` or `quiz`; has `position` and `is_required`. |
| Upload | a chunked MP4 transfer (server-made `upload_uuid`), used **once** to create or replace a video lesson. |
| Assignment | one "assign" action by HQ (audience + due date). |
| Enrollment | one person's assignment of one course (status, due date, progress, score). Every report row is one. |
| Progress | per person per video lesson: watched seconds, furthest point, skip attempts. |
| Attempt | one submitted quiz try (score, per-question points, answers). |

### Course status

```
draft ──publish──▶ published ──archive──▶ archived
                       ▲                      │
                       └──────restore─────────┘
```

Every course carries `allowed_transitions`: **render only those buttons**. `is_editable: false` (archived) hides every edit control. Only a **published** course can be assigned or seen by learners. Publishing is validated: `422 COURSE_NOT_READY` with `problems[]` (`no_lessons`, `no_required_lessons`, `video_missing` + `lesson_id`, `quiz_without_questions` + `lesson_id`).

Enrollment status: `not_started`, `in_progress`, `completed`, `cancelled` (history only). **Overdue is not a status**: `is_overdue: true` means open and past due; its count overlaps `not_started`/`in_progress`, so never add them up.

---

## 2. API contract essentials

All calls go through the BFF under `/api/toolbox/*` to `{TOOLBOX_API_URL}` (already includes `/api/v1`). Success is `{ "data": … }` except the course list (a bare Laravel paginator). **Every update is POST**, never PUT. `due_date` is `YYYY-MM-DD` and "today or later" is judged in **UTC**.

| # | Route | Phase |
|---|---|---|
| 1 | `GET courses` (status, search, store, per_page, page) | 1 · 6 |
| 2 | `GET course-audience?search=` (people only from 2 characters) | 3 · 6 |
| 3 | `POST courses` (multipart only when a cover is sent) | 1 |
| 4 | `GET courses/{id}` (builder, `upload{chunk_size_bytes,min_chunk_bytes,max_chunks}`) | 1 · 2 |
| 5 | `POST courses/{id}` (title, description, cover, remove_cover, status, `lesson_order`) | 1 · 2 |
| 6 | `POST courses/{id}/lessons` | 2 |
| 7 | `POST courses/{id}/lessons/{lessonId}` (`questions` replaces the whole list) | 2 |
| 8 | `DELETE courses/{id}/lessons/{lessonId}` → 204 | 2 |
| 9 | `POST media/video/uploads` (init) | 2 |
| 10 | `POST media/video/uploads/{uuid}/chunks/{i}` (multipart `chunk`) | 2 |
| 11 | `DELETE media/video/uploads/{uuid}` (always 200) | 2 |
| 12 | `POST courses/{id}/assignments` (`dry_run` first) | 3 |
| 13 | `POST course-enrollments/{id}` (`due_date`, `extra_attempt_lesson_id`) | 6 |
| 14 | `DELETE course-enrollments/{id}` (`result: deleted | cancelled`) | 6 |
| 15 | `GET course-reports/{id}` | 6 |
| 16 | `GET course-reports/{id}/people/{userId}` | 6 |
| 17 | `GET course-reports/{id}/export` (xlsx, whole filtered list) | 6 |
| 18 | `GET course-people/{userId}` | 6 |
| 19 | `GET course-learning` | 4 |
| 20 | `GET course-learning/{id}` | 4 · 5 |
| 21 | `POST lessons/{id}/progress` | 4 |
| 22 | `POST lessons/{id}/quiz-attempts` | 5 |
| 23 | signed `stream_url` (direct from the browser, **no bearer**, valid 4 h, Range) | 2 · 4 |

### Errors

Branch on `error.code`, never on the message. Domain codes (16): `COURSE_NOT_PUBLISHED`, `COURSE_NOT_READY`, `COURSE_ARCHIVED`, `COURSE_STATUS_TRANSITION`, `LESSON_ORDER_MISMATCH`, `LESSON_LOCKED`, `LESSON_HAS_PROGRESS`, `QUIZ_LOCKED`, `QUIZ_INVALID`, `QUIZ_NO_ATTEMPTS_LEFT`, `QUIZ_ALREADY_PASSED`, `VIDEO_UPLOAD_NOT_FOUND`, `VIDEO_UPLOAD_INCOMPLETE`, `VIDEO_UPLOAD_INVALID`, `VIDEO_UPLOAD_BUSY`, `ENROLLMENT_NOT_ACTIVE`. Plus HTTP/transport: 401 sign in again, 403 hide the feature (`FORBIDDEN`; the one saying *this service accepts user tokens only* is `USER_TOKEN_ONLY`: an employee token, courses are for users), 404 not found/not yours, 413 halve the chunk, 422 field errors, 429 wait, 503 *Auth server unavailable* + `Retry-After: 5` (`AUTH_UNAVAILABLE`: pizzasys did not answer, so retry after the wait and **never** sign the user out; the BFF forwards `Retry-After`). Four body shapes exist (domain, Laravel validation, bare 404, our BFF's envelope); `lib/courses/errors.ts` folds all of them into one `CourseError`, and `useCourseErrorText()` words it in the user's language.

### Video upload (guide §7)

MP4 only, no size limit, chunked: read duration/width/height in the browser (unreadable = not a playable video, stop) → `POST …/uploads` (the **server** makes the uuid and the chunk size) → chunks, **3 in parallel**, any order, a resend replaces → the last chunk joins and verifies the file (can take seconds) → `POST courses/{id}/lessons` with the uuid. Each chunk is retried up to 3× on network error or 5xx, waiting 0.4 / 0.8 / 1.2 s. **413 — or a network error after the retries, because nginx's 413 usually has no CORS headers — means: DELETE the upload, halve the chunk size (never below `min_chunk_bytes`, 256 KB), start again.** `VIDEO_UPLOAD_INVALID` (`not_mp4` / `size_mismatch`) means the server already deleted it: pick another file. If the *lesson* request fails (network/5xx) retry **with the same uuid**; disable the button while it runs (`VIDEO_UPLOAD_BUSY`). Cancel / failure / leaving the page ⇒ `DELETE` (keepalive on unload). Abandoned uploads are deleted after 24 h.

### Assign (guide §8)

Always **preview first** (`dry_run: true`, 200, nothing written → `{reaches, new, already, reactivate}`), then send the same body without it (201). `already` keep their old due date; `reactivate` were unassigned before and come back with their progress. Audience is `stores | store_roles | people`; `store_roles` with no `stores` means **every** store. **Store matching is exact**: someone whose grant is "all stores" is not reached by picking a store: pick them by name. The screen must say so.

`announce` (optional boolean, server default `true`) goes in the body of both the preview and the real call. `true`: the people who get the course (new + returning) receive a targeted announcement (type = the course's type, with an "Open course" button) and a bell notification. `false`: nothing is sent to them. The assign screen has a "Send an announcement" switch, ON by default, with a helper line and "Shown as: {type}" when the course has a type; the preview card and the done card say whether anything was sent. `announce` is not part of `assignKey`: flipping it keeps a still-valid preview.

### How progress is counted (guide §3: the server counts, the page only shows)

Progress moves ONLY through two calls: the player's `POST lessons/{id}/progress` and the quiz's `POST lessons/{id}/quiz-attempts`. Nothing else creates progress (opening a page or playing without reporting counts for nothing).
- **Video lesson**: `percent` = furthest second reached at normal speed ÷ duration, rounded down; completed at **90 %** (system-wide, the page says "Done at 90% watched"). Re-watching changes nothing. Refused parts (a jump ahead > 5 s, faster than 1×, a first report without the empty play report > 60 s) are not errors: `ignored_seconds`, and `skip_attempts` +1 per report (HQ sees both, they never block).
- **Quiz lesson**: no partial progress; done when ONE attempt passes (`score >= pass_percent`, default 80). `best_score` = the best attempt.
- **Course (one person)**: only REQUIRED lessons count. `progress_percent` = `required_done ÷ required_total`, rounded down, so it moves in STEPS (3 required → 0, 33, 66, 100): a video at 70 % still counts 0 for the course, which is why the lesson page shows the lesson's own % beside it. `quiz_score` = average of `best_score` over every quiz attempted, required or not. `is_overdue` is not a status. Adding a required lesson lowers unfinished people only (finished stay finished); removing or re-flagging a lesson recalculates everyone IN THE BACKGROUND, so new numbers can take a moment.
- **Report summary**: cancelled people are left out; `not_started + in_progress + completed = assigned`; `overdue` overlaps them; it follows the `store` filter only, never `status` or `search`.

### Player and progress (guide §3.0 and §12)

**Skipping by hops (found 2026-12-14).** The server credits the FURTHEST second reached (`watched_seconds` = `max_position`) and allows a report to start up to 5 s past it, so seeking 5 s ahead, playing a moment and repeating completes a 59 s video in under 10 s (93 % and "done"). The player therefore caps forward seeks at the furthest point actually watched (`forwardSeekLimit`), not at `seek_limit`. This only closes the UI; the real fix is on the backend (credit the SUM of the played segments, or refuse a segment that starts after `max_position`). Until then the report's "Watched" equals "Furthest point".

`src = video.stream_url`, starting at `resume_at`. Report `POST lessons/{id}/progress {segments:[[from,to]…≤50], position}`: an **empty** report on play (starts the server's clock), every 30 s while playing, and on pause / seek back / end / page leave (`fetch` with `keepalive`, **not** `sendBeacon`, which cannot send the bearer). Cap the seek bar at `seek_limit`, jump back to `resume_at` when past it, keep `playbackRate = 1` unless `seek_limit` is `null` (free mode). `ignored_seconds > 0` is **not an error**. A completed lesson answers `completed_now` + `next_lesson_id`; re-read `GET course-learning/{id}` to unlock the next one.

### Quiz (guide §13)

Send **answers only** (`{ "<questionId>": [optionIds] }`, a skipped question omitted), **never an attempt number**. The same answers inside 10 s are a *resend* (`resent: true`, no attempt used), so on a network/timeout/5xx failure resend the same body at once. `correct_options` arrives **only** when the quiz is passed or out of attempts: never reveal answers yourself. `multiple` scoring is partial credit, `(right picked − wrong picked) / right options × points`, floored at 0, all computed by the server.

### Public courses (`PUBLIC_COURSES_FRONTEND.md`)

A course with `is_public` is in the **course library**: any signed-in user finds it and starts it, with **no due date**. It can still be assigned too. `public_in_order: false` opens every lesson to self-started learners (the learner view then says `any_order`; lesson `state` already reflects it).

- **Library**: `GET course-library` (bare paginator; `search`, `course_type_id`) and `POST course-library/{id}/start` (201 started, 200 already had it, 404 not public or not published). BFF `app/api/toolbox/course-library/**`.
- **Enrollment `source`** is `assigned` or `self`. A `self` one has `due_date: null`: show no due date, on-time or overdue, and never open the move-due-date dialog (the server answers 422).
- **`course-learning`** has three lists: `to_do` (assigned only), `self_started`, `completed`. A course page without an enrollment looks the course up in the library and offers **Start**; it never starts by itself.
- **Counts**: `counts.self_started` is separate; every other count is assigned people only.
- **Reports take `source`** (`assigned` default, or `self`), one kind at a time: two tabs with `source_counts` badges, `?source=self` in the URL, one export file per source. For `self`, `overdue` / `completed_on_time` / `on_time_percent` are `null` and `status=overdue` is refused, so the query drops it (and the due-date sort).
- **Seeking** (user-requested 2026-12-28): in a public course every learner, assigned or self-started, may skip ahead (`openSeek` in `course-player.tsx`); speed stays 1×. It is a player change only: the server still credits what was watched in order, so skipped parts do not count, HQ sees them as skips, and the 5 s hop described under "Player and progress" is possible again in these courses.
- **Everyone is notified once** when a course becomes public AND published, and it cannot be undone: publishing a public course asks first, and turning public on for a published one warns above Save.
- **A server without the feature** sends no `is_public`, `source_counts` or `self_started` (and has no library route). The library tab, the public switches, the filter, the report tabs and the assign hint then stay hidden, and all appear by themselves when the backend ships: `lib/hooks/use-public-courses.ts` asks `course-library` (404 = no feature); the rest reads the new fields. As of 2026-12-27 the testing server is like this.

### Notifications (guide §14)

`course_assigned`, `course_due_soon` (2 days before up to the due date), `course_overdue` (the day after). `action_url` is `/toolbox/courses/{courseId}` (prefix configurable on the server): the dashboard routes it to the learner's course page, never to the Toolbox URL itself.

---

## 3. Frontend map

### Routes (`app/[locale]/(dashboard)/dashboard/courses/`)

| Route | Screen | Who | Phase |
|---|---|---|---|
| `courses` (`?tab=learn\|library\|manage\|reports\|people`) | tabbed home; tabs hidden by permission, an unavailable `?tab=` falls back to *learn* without rewriting the URL | everyone / by rule | 0 |
| `courses/manage` · `reports` · `people` | redirect to the matching tab (they are breadcrumb targets) | — | 0 |
| `courses/[courseId]` | learner course page — **target of the notification link** | assigned user | 4 |
| `courses/[courseId]/lessons/[lessonId]` | player or quiz by lesson type | assigned user | 4 · 5 |
| `courses/manage/[courseId]` | builder (Lessons · Assignments tabs; details are a popup) | manage | 1 |
| `courses/manage/[courseId]/assignments` | assign screen (named `assignments`, not `assign`: the breadcrumb label for `assign` already means "Assign Store") | manage | 3 |
| `courses/reports/[courseId]` | one-course report + export | reports | 6 |
| `courses/reports/[courseId]/people/[userId]` | one person in one course (+ actions with the manage rule) | reports | 6 |
| `courses/people/[userId]` | a person's history | reports | 6 |

Breadcrumbs are built from URL segments by the shared `breadcrumbs.tsx`, so every static segment that appears in the trail (`manage`, `reports`, `people`, `lessons`, `assignments`) must resolve to a page or a redirect, and has a label in `breadcrumbs.*`.

Sidebar: one **Courses** item (`GraduationCap`) in the Toolbox group, mirrored in the bottom nav (`lib/nav/bottom-nav-items.ts`, `id: "courses"`). It is **always shown** to a signed-in user (no `requirements`): every user has *My courses*, and a rule-based gate hid the item from everyone who only learns, store managers included.

### Gating (`lib/courses/access.ts`, `lib/hooks/use-courses-access.ts`)

Read from the user's **global** grants, as `COURSES_PERMISSIONS.md` §2 prescribes: the names in the auth store's `globalPermissions` (given directly + from roles given directly) plus the names of `user.globalRoles`. **Never** `allPermissions` (it mixes in store permissions) or a store's `effectivePermissions` (per store): a menu built from those would answer 403. No auth rule is probed, so this works whether or not pizzasys has seeded rules.

| Screen / menu | Shown when |
|---|---|
| sidebar item, bottom-nav item, *My courses* and *Course library* tabs | always (signed-in) |
| Manage tab, editor, lessons, video upload, Assign | `manage courses` (or super-admin) |
| person screen's buttons (move due date, extra attempt, unassign) | `manage courses` |
| Reports tab, a course report, the export, People tab, a person's history | `view course reports` (or super-admin) |

`useCoursesAccess()` returns the booleans (`coursesAccessFor` is the pure version); `visibleTabs()` turns them into the tab list. Pages that need a permission are wrapped in `CoursesAccessGuard` (`components/courses/shared/access-guard.tsx`): without it the screen shows a no-access card and calls nothing; a reports-only user on an editor URL is redirected to that course's report.

### Layers

```
types/courses.types.ts                         wire types, 1:1 with the guide (snake_case, not remapped)
lib/api/services/courses.service.ts            HQ: list/get/create/update, lessons, audience, assign, enrollments
lib/api/services/course-learning.service.ts    learner: list/get, progress (axios + keepalive fetch), quiz attempt
lib/api/services/course-reports.service.ts     report, person, history, export (blob)
lib/api/services/course-upload.service.ts      init / chunk (stall abort) / cancel (keepalive)
lib/courses/                                   pure logic, no React: errors, access, dates, format, retry, http, download,
                                               list-url (filters ⇄ URL), status (labels, transition → action), cover, course-form (validation, changed keys),
                                               upload-plan (chunk count, halving, file refusals), video-meta (strict MP4 metadata read), reorder,
                                               quiz-draft (editor draft ⇄ payload, the pre-checks), stream-url (https upgrade of `stream_url`),
                                               assign (audience draft, validation, payload, preview-staleness key),
                                               watch-tracker (which stretches were played, merge ≤ 50, effective seek limit)
lib/hooks/use-courses-access.ts, use-course-error-text.ts, use-courses-list.ts, use-course.ts, use-course-stores.ts, use-debounced-value.ts,
                                               use-course-video-upload.ts (the chunked upload state machine),
                                               use-course-audience.ts (stores/roles list, debounced people search), use-course-directory.ts (the account directory for the store and specialist lists), use-course-assign.ts (preview → assign),
                                               use-learning-list.ts, use-learner-course.ts, use-lesson-progress.ts (the progress reporter),
                                               use-ever-true.ts (mount a lazy dialog only after its first open)
app/api/toolbox/{courses,course-*,lessons,media}/…   18 BFF routes; app/api/toolbox/_lib/courses-proxy.ts
components/courses/**                          UI: shared/ (status badge, cover, states, cover picker), manage/ (filters, table, create dialog, Manage tab),
                                               builder/ (header with the Edit details popup and the next-step line, edit-details-dialog, Lessons (add/edit/replace/delete/reorder; each video lesson shows its player in the row via lesson-video-player, no preview button; quizzes are moved last after a video is added), video, quiz and settings dialogs,
                                               Assignments history, readiness problems), assign/ (assign screen, choice list, inline people chooser (By store / Specialists / By name, chosen list under it; no popup since 2026-12-09), name search, preview card),
                                               learner/ (My courses tab, course card, course page, lesson screen, CoursePlayer, due chip,
                                               QuizLesson + QuizQuestion, LessonDonePanel), reports/ (Reports tab, course report: summary cards, filters, sortable table, Export;
                                               person report: lesson cards, attempts, move due date / unassign / grant attempt; People tab, person history)
lib/hooks/use-public-courses.ts (does the server have public courses), use-course-library.ts, use-library-entry.ts, use-start-course.ts;
                                               learner/library-tab + join-course, shared/public-fields + public-badge, reports/self-started-badge
lib/courses/report-url.ts (report filters ⇄ URL), pager.ts (paginator → shared pager); lib/hooks/use-course-resource.ts (read + reload, keeps old data),
                                               use-quiz-text.ts (question ids → text for the person report)
```

Services use bare `axios` against `/api/toolbox` with the bearer from `localStorage["auth-token"]`, **never** `axiosClient`: its 401 interceptor logs the user out, while a Courses 401 must become a typed `NOT_AUTHENTICATED` the page can explain (the unsent video progress is kept). There is **no new Zustand store** (hooks + URL state), so nothing is added to `resetIdentityScopedCaches()`.

BFF details that can't be inferred: the UUID and chunk-index segments are validated (`isUuid`, `isChunkIndex`), the chunk POST is a size-capped (8 MiB) verbatim multipart passthrough with a 120 s timeout, and the xlsx export is streamed binary (the usual Toolbox helpers read `.text()` and would corrupt it).

### Build status

| Phase | Scope | Status |
|---|---|---|
| 0 | foundations: types, BFF, services, access, nav, page shell, i18n, CSP, docs, live smoke test | done 2026-12-08 (pizzasys rules for courses missing on testing — see §5) |
| 1 | HQ course list, create, builder shell, status workflow | done 2026-12-08, browser-checked on testing (§5); the Lessons tab is read-only until Phase 2 |
| 2 | video upload, quiz editor, lesson management, reorder | done 2026-12-08, browser-checked on testing (§5); drag-and-drop itself not exercised (the ↑/↓ buttons were) |
| 3 | assign | done 2026-12-08, browser-checked on testing (§5); roles mode and the `COURSE_NOT_PUBLISHED` path were not exercised |
| 4 | learner list, course page, player, progress, notification routing | done + browser-checked 2026-12-08 (see §5; the 429 path and a real notification click were not exercised) |
| 5 | learner quiz + completion | done + browser-checked 2026-12-08 (see §5) |
| 6 | reports, person detail, people search, export | done + browser-checked 2026-12-08 (see §5); unassign, grant-attempt and the non-super-admin views were not exercised |
| 7 | hardening, RTL/a11y pass, final docs | done + browser-checked 2026-12-08 (see §5); the non-super-admin experience still waits for the pizzasys rules |

---

## 4. Rules worth knowing

- **UTC dates.** The minimum `due_date` is today in UTC; a local "today" can be rejected near midnight (`lib/courses/dates.ts`).
- **Multipart booleans.** A cover create/update is multipart only when a file is present, built with `buildNestedFormData` (booleans become `"1"` / `"0"`); `remove_cover` and every other field are JSON otherwise (a plain `{"remove_cover": true}` is accepted and clears `cover_url`, checked in Phase 1). A save sends only the keys that changed.
- **Never invent** an upload uuid, an attempt number or a stream URL.
- **The API signs `stream_url` as `http://`.** Over http the host answers 404 and the CSP refuses it; `lib/courses/stream-url.ts` upgrades the scheme to https (loopback excepted) and `courses.service.ts` applies it to every course/lesson it returns. Any new service that returns a `stream_url` (the learner one, Phase 4) must do the same. Ask the backend to fix it at the source (APP_URL / trusted proxy), after which the helper is a harmless no-op.
- **Upload order.** Chunks 0…N-2 go three at a time, the LAST chunk goes alone (it joins and verifies the file, so its answer is slow: the dialog says "Finishing up on the server…"). Progress counts bytes that left the browser, so it can sit at 99% for a while on a slow link. Closing the dialog, cancelling, failing or leaving the page DELETEs the upload; a used uuid is released.
- **Quiz editor.** Editing questions REPLACES the whole list; once someone has an attempt (`has_attempts`) the questions are read-only and only title, required, pass % and attempts change. Validation is live after the first Save click, and a QUIZ_INVALID answer is mapped to its question via `question_index`.
- **Reorder** sends EVERY lesson id; the list updates at once and rolls back with a toast if the server refuses (a LESSON_ORDER_MISMATCH also re-reads the course).
- **Assign: preview first.** `Assign` is enabled only while the last dry run matches the current inputs (`assignKey`: audience, due date and the sorted stores/roles/user ids, nothing else) and reaches at least one new or returning person. Editing anything greys the preview as out of date. Store matching is exact (a person with an "all stores" grant is not reached by a store; the screen says so permanently). For *Roles at stores*, `stores` is sent only when "Only these stores" is chosen; omitted = every store. `already` keeps the old due date, so the result says so.
- **Learner screens never re-implement a rule.** `state` (done / open / locked), `free_mode`, `seek_limit`, `completed_now` and `next_lesson_id` come from the server; a locked row is not a link and says "Finish “X” first" from `blocking_lesson_id`. The course page and the lesson page each READ the course fresh on mount (no cache), which is how the next lesson unlocks; after `completed_now` the lesson page also quietly re-reads.
- **Qualities and transcode status.** `video.qualities` (learner and admin, low → high, `high` always there; `low`/`medium` only once their file exists) holds `{key, label, stream_url}` per level; `withSecure*Streams` upgrades each link like `stream_url`. The player (`course-player.tsx`, helpers in `lib/courses/video-quality.ts`) starts at the saved pick (`localStorage` `course-video-quality`) else by `navigator.connection.effectiveType` (2g → low, 3g → medium, otherwise high; unsupported → medium), nearest available level as fallback. The quality menu shows only with 2+ levels; switching keeps position and play state (clamped to the seek limit). A 15 s stall drops ONE level (never up, not saved) with a brief notice and skips the fresh-link re-read; only at the lowest level does the old re-read run. A re-read keeps the level in use and takes its new URL. Admin videos also carry `transcode_status` (`none|pending|processing|downloading|completed|failed`) and `transcode_error`: the lesson row shows a muted "Preparing 360p/480p/720p…" chip while working, the level labels when `completed`, a red chip plus the reason and a "Try again" button (`manage courses`) when `failed`; the button calls `POST courses/{id}/lessons/{lessonId}/transcode` (202, the lesson) via the BFF route of the same path and re-reads the course. The row does not poll: reload to see progress.
- **Player.** `src` is the signed `stream_url` (https-upgraded by `withSecureLearnerStreams` in `course-learning.service.ts`, no bearer). The seek bar's limit is `max(seek_limit, furthest point played in this visit)` — playback runs ahead of the last 30 s report, so the server's number alone would snap a learner back during normal viewing; a forward seek beyond it snaps back, going back is always allowed. Speed is forced back to 1× on `ratechange` while `seek_limit !== null`; the speed menu exists only in free mode. The timeline is `dir="ltr"` in Arabic. After "lesson complete" the re-read brings a freshly signed link, which the player ignores (only a failed load adopts it: ≤ 2 automatic re-reads, the Reload button is unlimited).
- **Progress reporting** (`useLessonProgress` + `WatchTracker`): an EMPTY report on play (starts the server's clock), every 30 s while playing, on pause / seek / end, and on `pagehide`, a hidden tab and leaving the lesson via `fetch(..., { keepalive })` (never `sendBeacon`: no bearer). One request in flight; a failed report puts its stretches back; a 429 waits `Retry-After`. A playhead step over 3 s that no seek event announced is not credited. Segments and position are sent with 2 decimals — whether the API accepts fractions is still to be confirmed live (§5). `ignored_seconds > 0` is a quiet note, never an error.
- **Notifications.** `course_assigned` / `course_due_soon` / `course_overdue` open `/dashboard/courses/{id}` (`getCourseNotificationHref`: numeric `data.course_id`, else the id in `action_url`, else the list; the Toolbox URL itself is never followed). They have a "Courses" filter chip, a destination chip, their own icon/colour (sky / amber / red) and the sidebar dot on the Courses item.
- **Quiz** (`QuizLesson`, `QuizQuestion`, `useQuizAttempt`, pure `lib/courses/quiz-answers.ts`). The body is the answers only (`{ "<questionId>": [optionIds] }`, an unanswered question left out) and NEVER an attempt number; "Attempt n of m" is display. Submit is hidden once `passed` or `attempts_left === 0`, disabled while sending, and a lost reply (network / timeout / 5xx) re-sends the SAME answers at once, up to twice — inside 10 s the server answers a resend with the stored result (`resent: true`, no attempt used). Answers are revealed only from `correct_options` (the reply that passed or used the last attempt) or the course read's `answers_revealed` + `is_correct`; a failed attempt with tries left shows only ✓/✗ and points per question. `QUIZ_ALREADY_PASSED` / `QUIZ_NO_ATTEMPTS_LEFT` re-read the course so the screen shows where things stand; `LESSON_LOCKED` swaps in the locked card. A passed (or out-of-attempts) quiz shows its answers read-only; the big "Course complete" screen (`LessonDonePanel`) is shown only at the moment the course completes, never on a revisit.
- **Summary cards follow the `store` filter only**, not status or search: don't recompute them from the table.
- **Export = the whole filtered list**, fetched as a blob with the bearer and named from `Content-Disposition`.
- **Counts overlap** (`overdue` sits inside `not_started`/`in_progress`).
- The person report has **no question text**, only ids and points; with the manage permission the builder can map ids to text (`useQuizText`, best effort), a reports-only user sees points.
- **Person actions need `manage courses`** (move due date, unassign, grant one more attempt); a reports-only user sees the page without them. A cancelled enrolment disables them (`ENROLLMENT_NOT_ACTIVE`). Unassign answers `deleted` (never started: the row is gone, so the page goes back to the report) or `cancelled` (history kept), and the toast says which. Granting an attempt is refused for a passed quiz (the button is disabled and says "Already passed").
- **Report URL state** (`lib/courses/report-url.ts`): `q`, `status`, `store`, `sort`, `dir`, `page`, `per_page` (max 200); progress / quiz score / completed / last activity sort descending first. `overdue` is a status choice but a flag on the server, so it overlaps the others.
- **Lazy code.** The four lesson dialogs of the builder (video upload, quiz editor, settings, preview) are `next/dynamic` (`ssr: false`) and mounted by `useEverTrue` only after their first open, then kept mounted so the close animation and their state survive; the learner `CoursePlayer` is `next/dynamic` with a 16:9 skeleton (a quiz lesson never downloads it). The drag-and-drop (`@dnd-kit`) lives in `lessons-panel.tsx`, which only the builder route loads, so it is already off every other page; the ↑/↓ buttons stay the keyboard-and-touch way to reorder.
- **Loading is announced.** Every skeleton root is `role="status" aria-busy="true"` with an `aria-label` from `useLoadingLabel()` (`courses.states.loading`), never `aria-hidden`.
- **Offline / unreachable.** A failed refresh keeps the data already on screen and toasts "Couldn't reach the server" (`NETWORK`); a failed FIRST load shows `CoursesErrorState` with Try again; the player keeps unsent progress and re-sends it, and a video upload that loses the connection fails with the network sentence without shrinking its chunks while the browser reports offline (the halving is only for a 413 or a refusal that arrives while online). The upload's offline path was not run live.
- **Small edits are popups.** Title / description / cover are edited in `EditDetailsDialog` (pencil beside the title, or "Add a description"), not in a tab: the builder has two tabs, Lessons and Assignments, and an old `?tab=details` link opens the popup and drops the param. The dialog starts from the saved course on every open, sends only changed keys, and ignores a backdrop click while there are unsaved edits. The header also says the next step (add a lesson → publish → assign), in neutral text. The look is the dashboard's own: neutral tokens, no tinted accents.
- **Named people = inline people chooser** (`assign/people-chooser.tsx`, shown right on the page under "Named people", no popup — user-requested 2026-12-09; every tick applies at once and the chosen list sits under the tabs; it switches between a store list and a dropdown by container width, not viewport): tabs By store (pick a store, tick its team), Specialists (role filter + search) and By name (the old search). One list across the tabs. `GET course-audience` can only SEARCH people (2+ chars, 10 max, no store or role filter, checked live 2026-12-08), so store teams and specialists come from the account directory `GET /users?per_page=500` (`course-directory.service.ts`, whole directory in one call, cached 5 min per sign-in, pure rules in `lib/courses/directory.ts`): a store team = people with a grant at that store, minus super-admins and people holding a company-wide specialist role; a specialist = anyone holding a role other than Store Manager / Screens User / super-admin, company-wide or at a store (those people also stay in their store teams). Both services use the same user id. `/users` needs the user-management permission: on `FORBIDDEN` the dialog says so and offers By name only.
- The shared `DatePicker` keeps its popover open after a day is picked and Escape closes the popover and the dialog together: both are the shared component's behaviour, not changed here.

## 5. Verified against the live API

Checked 2026-12-08 on the testing stack (`authtesting` + `toolboxtesting`), signed in as a **super-admin**.

**Works**
- `GET /api/toolbox/course-learning` → 200 `{ "data": { "to_do": [], "completed": [] } }`; `GET /api/toolbox/courses?per_page=3` → 200, a bare Laravel paginator (`current_page, data, first_page_url, from, last_page, last_page_url, links, next_page_url, path, per_page, prev_page_url, to, total`), `total: 0`: no courses exist on testing yet.
- Without a token the BFF answers 401 `NOT_AUTHENTICATED`; a non-numeric id, a non-UUID upload id and a non-numeric chunk index answer 400 `INVALID_REQUEST`.
- The served CSP header carries `media-src 'self' blob: https://notificationstesting.lcportal.cloud https://toolboxtesting.lcportal.cloud`.
- The sidebar item, the tab bar (`?tab=` deep link, fallback to *learn*) and the Arabic/RTL layout render with no console errors (only the dev HMR websocket noise).

**Superseded 2026-12-14.** On 2026-12-08 testing pizzasys had no course rules, so every non-super-admin was default-denied. The backend team has since added the role and permissions (`COURSES_PERMISSIONS.md`) and the dashboard no longer probes rules for Courses (see *Gating*). The table below is what pizzasys holds server-side (`ToolboxAuthRulesSeeder`), kept for reference; run `RolesAndPermissionsSeeder` then `AuthRulesSeeder` and give `Training Manager` to each HQ person **globally**.

| Method + path | Who (from the guide) |
|---|---|
| `GET /v1/course-learning`, `GET /v1/course-learning/*` | any signed-in user |
| `POST /v1/lessons/*/progress`, `POST /v1/lessons/*/quiz-attempts` | any signed-in user |
| `GET /v1/courses`, `GET /v1/course-audience` | `manage courses` OR `view course reports` |
| `GET /v1/courses/*` and every `POST`/`DELETE` under `/v1/courses`, `/v1/courses/*`, `/v1/courses/*/lessons`, `/v1/courses/*/lessons/*`, `/v1/courses/*/assignments`, `/v1/course-enrollments/*`, `/v1/media/video/uploads`, `…/uploads/*`, `…/uploads/*/chunks/*` | `manage courses` |
| `GET /v1/course-reports/*`, `…/*/people/*`, `…/*/export`, `GET /v1/course-people/*` | `view course reports` |

Old paths renamed 2026-12-07 (`/my/courses/*`, `/course-videos/uploads/*`) are gone from Toolbox and the rules are off; nothing in this repo uses them.

**Still to verify (needs data that does not exist yet)**
- 429 behaviour of `lessons/*/progress` (the 30 s cadence never reaches it): not exercised.
- Whether the three notification types carry a numeric `course_id` in `data`: not testable without a real notification; the parser (checked as a pure function: `data.course_id` first, else `/courses/(\d+)` in `action_url`, else the list) covers both.

**Verified in Phase 1 (2026-12-08, super-admin, on testing)**
- `POST /courses` (JSON) → 201, a draft; `POST /courses/{id}` with only `description` → 200; with a PNG cover (multipart) → 200 and `cover_url` becomes an absolute `https://toolboxtesting.lcportal.cloud/storage/course-covers/….png`; with `{"remove_cover": true}` (JSON) → 200 and `cover_url` is `null`.
- Publishing an empty draft → 422 `COURSE_NOT_READY` with `problems: [{ "problem": "no_lessons" }]`, shown in the builder's amber card. With one required quiz lesson, publish → archive (confirm dialog) → restore all work, and the header buttons are exactly `allowed_transitions` (draft → Publish; published → Archive; archived → Restore). An archived course has no edit controls.
- `GET /course-audience` (no `search`) → `stores[]` with a name and a store number such as `03795-00001`; the list's `store` filter takes that store number (`?store=03795-00001` → 200). Search is debounced (one request per pause), status/store/search/page all live in the URL, "Clear all" resets them.
- The list and builder render in English and Arabic (RTL mirrored: back arrow, cover/title side, tabs, table columns) and at 375 px (cards). Console: no errors.
- A lesson created through the API (`POST /courses/{id}/lessons`, quiz) appears in the Lessons tab with its type, required flag and "1 question · pass at 80% · 3 attempts · 1 point". The test course left on testing is **#1 "Phase 1 test - Dough 101"** (published, one quiz lesson).
- Dev-server note: the first request to each BFF route and each `?tab=` change compile on demand (10–20 s); an element that "does nothing" right after a click is usually that, not a bug.

**Verified in Phase 2 (2026-12-08, super-admin, on testing)**
- **Stream URL.** `stream_url` is absolute and on the API host, but with the **`http://` scheme**: `http://toolboxtesting.lcportal.cloud/api/media/course-videos/{id}?expires=…&u=…&signature=…`. Over http: nginx 404 (and the CSP blocks it: "violates … media-src"). The same URL over **https**: `206 Partial Content`, `Accept-Ranges: bytes`, `Content-Range: bytes 0-1/45413`, `Access-Control-Allow-Origin: *`, `Content-Type: video/mp4`. The signature does not cover the scheme. With the https upgrade the admin preview plays (readyState 4, 320×180, duration 3.96 s) and the CSP `media-src` entry for the Toolbox origin is enough, so no same-origin rewrite is needed.
- **Upload.** A 44 KB MP4 (made in the page with MediaRecorder) → init 201, chunk 0 → 201 complete → lesson 201 with `0:04 · 320×180` read from the file. A 40 MB MP4 (the same file plus a `free` box) → 9 chunks of about 5 MB, chunks 0-7 answered 202, the last alone answered 201; progress, speed and "Cancel upload" show; Cancel mid-way aborts the in-flight chunks and sends DELETE → 200; closing the dialog after a finished upload also DELETEs it. The 413-halving path was not exercised (the server never refused a chunk).
- **Quiz.** A two-question quiz (one answer + several answers) created through the dialog → 201; the Save click on an empty form shows "4 things to fix" with a "Go to the first" button and focuses the title; the live count falls as fields are fixed; Edit opens prefilled with Save disabled until something changes; Cancel with edits asks "Discard your changes?".
- **Lessons.** The ↑ button reorders (`POST courses/1` with every lesson id) and the order survives a reload; delete → confirm → 204 and the list re-reads; an archived course shows the lessons with Preview only (no add, edit, reorder or delete) and Restore brings the controls back.
- Arabic/RTL: the panel and the quiz dialog mirror correctly; free text uses `dir="auto"` so a mixed-language question keeps its punctuation.
- Test data left on testing: course **#1** now has two lessons, the original quiz and a 44 KB video lesson "phase2-test".

**Verified in Phase 3 (2026-12-08, super-admin, on testing)**
- `POST /courses/1/assignments` with `dry_run: true` → 200 (a store with 9 people previewed as 9 reached / 9 new); the real call → 201 and the builder's Assignments tab then shows "Named people · due Dec 21, 2026 · 1 new". Re-previewing the same person → 1 reached, 0 new, 1 already, "Nobody new to give it to" and Assign stays disabled.
- A past due date is refused client-side ("Pick today or later"); people search waits for 2 characters and is debounced; Arabic/RTL mirrors (segmented control, back arrow, store list).
- Layout lesson: a `<fieldset>` has `min-width: min-content`, so a long store list made the page scroll sideways; the form grid uses `minmax(0,1fr)` and the fieldset `min-w-0`.
- Test data: course **#1** is now assigned to the super-admin account (due 2026-12-21).

**Verified in Phase 4 (2026-12-08, super-admin, on testing)**
- My courses card, the course page (done / open / locked rows, "Finish “phase2-test” first", 1 of 3 required lessons = 33%) and the locked-lesson screen render; the video plays over https (the `http://` upgrade is applied by `course-learning.service.ts` too).
- **Progress API.** Fractional seconds are accepted (`segments:[[0.27,5.74]]`, `position:5.741` → 200). An empty report on play → 200. The server **floors watched seconds** (5.74 s watched → `watched_seconds: 5`), so a lesson only reaches 90% when the video is long enough: a 4 s video tops out at 75%, hence a 20 s test video. `seek_limit` = furthest watched second + 5; `resume_at` follows the last reported position.
- **Player.** Forward seeks snap back to the limit, speed is forced to 1×, resume starts at the saved second, pause/seek/end reports carry the right segments. Playing 20 s to the end → the last report answers `completed_now: true`, the page shows "Lesson complete" with Next lesson (→ lesson 3) and the picture stays on the last frame (no restart from the fresh signed URL). The course page afterwards shows lesson 1 done, progress 33%.
- **Arabic/RTL:** course page and lesson page mirror (back arrow, progress fill from the right, control order) and the timeline stays left-to-right.
- **Notification routing** was checked as a pure function (see Still to verify); a real bell click needs a real `course_*` notification, which no one has sent yet.
- **Test-environment gotcha:** the Browser pane reports `document.visibilityState === "hidden"` even when shown, and Chrome then pauses video-only media ("background media was paused to save power"; the test videos have no audio). The player is not at fault: with a script that re-plays on pause, the full 20 s run produced a normal report sequence. In a real tab this does not happen.
- Test data: course **#1** order is now lessons 4 (20 s video, done), 3 ("phase2-test", 75%), 1 (quiz). Not exercised: keyboard shortcuts, fullscreen, the media-error re-read, the page-leave keepalive report, 429, mobile width.

**Verified in Phase 5 (2026-12-08, super-admin, on testing)**
- Quiz of two questions (single, 1 point + multiple, 2 points). Attempt 1 with a wrong single and one of two right options → `POST lessons/1/quiz-attempts` body `{"answers":{"4":[8],"5":[9]}}` → 201, `score 33.33`, `points {4:0, 5:1}` (the multiple question gives `(right − wrong)/right × points` = 1/2), `correct_options: null`. The screen shows "Not passed yet", "Not correct · 0/1", "Partly right · 1/2" and NO right answers, then Try again → "Attempt 2 of 3".
- Attempt 2 with every right option → 201, `score 100`, `passed`, `completed`, `course.status: "completed"`, `correct_options {4:[7],5:[9,10]}`: "You passed", the right options marked, then the Course complete screen. Reloading the lesson shows the passed quiz read-only with the right answers and no verdict chips; the course page says Completed 100% with the free-mode banner.
- Re-sending the same answers after the quiz was passed (well over 10 s later) → 409 `QUIZ_ALREADY_PASSED`: the 10 s resend window is real and short. The lost-reply resend path itself (network failure) was not exercised.
- Free mode on a video lesson (course completed): the speed menu appears, a seek to 3.5 s stays, `playbackRate = 2` is kept.
- Arabic/RTL: the quiz screen mirrors (marks, labels, back arrow); question text typed in English keeps its own direction (`dir="auto"`).
- Test data: to make the quiz reachable, "phase2-test" was made OPTIONAL (its 4 s video can never reach 90%) and the quiz now has the two questions above (course #1 is Completed for the tester). Not exercised: out-of-attempts (needs three failed tries), `QUIZ_NO_ATTEMPTS_LEFT`, an optional quiz.

**Verified in Phase 6 (2026-12-08, super-admin, on testing)**
- Course report `/dashboard/courses/reports/1`: eight summary cards (assigned 2, not started 1, in progress 0, completed 1, overdue 0, completion 50%, on time 100%, average quiz 100%), the table (Adler Morgan completed 100% on time, Natalya not started), sort by header (`?sort=progress&dir=desc` → `asc` on a second click, `aria-sort` follows), `?status=overdue` → the "No one matches these filters" state with Clear all. The paginator of this endpoint carries no `from`/`to`; `toPagerPage` derives them ("1–2 of 2").
- Export to Excel: whole filtered list as a blob (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, 4.8 KB), saved as `course-1-report-2026-12-08.xlsx` with the toast "Saved …". The Store column shows "—" for these two enrolments (the report row carries no store).
- Person report `/reports/1/people/1`: status/due/quiz/started/last activity/completed cards, "2 of 2 required lessons done", lesson cards (video watch stats, quiz pass mark / attempts 2 of 3 / best 100%), "Show all 2 attempts" listing each attempt with question TEXT (super-admin can manage) and points (attempt 1: 33.3%, 0/1 and 1/2). Move due date: dialog says "Now due Dec 21, 2026", saved Dec 22 → the page shows it, then restored to Dec 21. Unassign opens its confirm dialog (Cancel keeps everything; the destructive path was NOT run on the test data).
- Arabic/RTL (person report and course report) mirror, no raw keys on screen, no console errors; at about 680 px the report becomes cards.
- Layout lessons: the summary grid uses container queries (`@md`, `@4xl`), not viewport breakpoints, because the sidebar takes a third of the screen; the cards wrap their labels instead of truncating them.

**Verified in Phase 7 (2026-12-08, super-admin, on testing)**
- All 16 domain codes plus `NOT_AUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `PAYLOAD_TOO_LARGE`, `TIMEOUT`, `NETWORK`, `SERVER`, `CONFIG_MISSING`, `CANCELLED`, `VALIDATION`, `UNKNOWN`, `RATE_LIMITED` (+ `_WAIT`) have a sentence in `courses.errors` in BOTH languages (checked with a script); the only place the server's English `message` can reach the screen is the `UNKNOWN` fallback.
- Lazy dialogs: "Add quiz" opens normally after the lazy load (labelled fields, radiogroups, a Close button); the lesson page loads the player lazily and plays (readyState 4, controls labelled Play / Playback speed / Mute / Full screen).
- Simulated unreachable server (XHR forced to fail) while pressing Refresh on the person report: the page keeps its data and the toast says "Couldn't reach the server. Check your connection and try again."
- 375 px: no sideways scroll on the course report, the person report and the builder; the lesson page in Arabic mirrors correctly (back arrow, ▶/Next arrow, progress side; the timeline stays left-to-right).
- Icon-only buttons all carry `aria-label` (+ `title`), the player's seek bar has `aria-valuetext`, and every error card is `role="alert"`.
- Not done on purpose: the shared `DatePicker` behaviours noted above, and a Lighthouse-style audit (no tooling in the repo).

**Verified in the UX pass (2026-12-08, super-admin, on testing)**
- Edit details popup: opens from the header pencil, Save stays off until something changes, a real save closed it and updated the header at once (restored afterwards). `?tab=details` is no longer a tab.
- Choose people: By store shows Chatterton's team (36 of its 45 accounts; the rest are specialists or admins), Select all picks them, Specialists lists 23 people with their roles, ticking shows the chips under the tabs ("1 person chosen"). Arabic: the dialog mirrors with no raw keys. Not run: the FORBIDDEN fallback (no non-admin account to try) and a real assignment from the new picker.

## 6. Open questions

1. Reference UI `app.js` is missing from the workspace (see top).
2. ~~Video host / Range~~ resolved in Phase 2 (§5): same host, Range works over https. Still open for the backend: the API returns `http://` URLs.
3. Deploys: the reverse proxy's `client_max_body_size` on the dashboard side is not visible from the repo; the 413-halving logic covers it.
- People tab: search needs 2 characters ("nata" → Natalie Jason, Natalya); history page `/dashboard/courses/people/35` lists "Phase 1 test - Dough 101 · Not started · 0% · Due Dec 16, 2026".

> 2026-12-13: the People tab (search a person, see every course they were given), its history page `/courses/people/[userId]`, the BFF route `/api/toolbox/course-people/[userId]` and the `GET /v1/course-people/*` rule were removed and then RESTORED the same day at the user's request: the app should use every endpoint the backend team built. The tab needs `view course reports` (rule `GET /v1/course-people/*`).
