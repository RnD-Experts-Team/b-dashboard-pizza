# Announcements (v2)

_Last updated: 2026-12-30_

The Announcements feature: an admin posts an announcement (title, HTML body, one image / GIF / video, an accent colour). Users see it in a forced on-load popup (every unseen one, queued) and on `/dashboard/announcements`. There they can like it, comment (text + image / GIF; comments can be liked too), @mention people and vote in its poll. Each post has its own settings (comments, likes, mentions, like count, notify). Admins get a report per post and an overview of all posts.

- **Backend:** the Notifications service (`NOTIFICATIONS_API_URL`).
- **Frontend path:** the usual 4 layers. Component → hook / Zustand store → `lib/api/services/announcement*.service.ts` → `app/api/announcements/**` (BFF proxy) → Notifications.

---

## 1. Backend contract (from the backend team, 2026-11-23)

All routes are under `/api/announcements` on the Notifications service. Every request uses the normal bearer token (`Authorization: Bearer <token>`, `Accept: application/json`). There is no announcement-specific auth.

### 1.1 Announcement

```jsonc
{
  "id": 1,
  "type": "general",                 // free text, default "general"
  "title": "string",
  "body": "string",                  // HTML
  "version": "string|null",
  "is_active": true,
  "is_pinned": false,
  "starts_at": "2026-11-20T00:00:00.000000Z or null",
  "ends_at": "2026-11-20T00:00:00.000000Z or null",
  "media_url": "https://.../storage/announcements/media/....png or null",   // READ-ONLY
  "media_type": "image | gif | video | null",
  "media_width": 1280,               // video only, null otherwise
  "media_height": 720,               // video only, null otherwise
  "media_duration_seconds": 42,      // video only, null otherwise
  "color_start": "#ff6b6b or null",
  "color_end": "#4ecdc4 or null",
  "likes_count": 3,                  // when the endpoint includes it
  "liked_by_me": true,               // when the endpoint includes it
  "seen": true,                      // only on visible / unseen
  "created_at": "...",
  "updated_at": "..."
}
```

**`media_url` is read-only:**
- Never send it.
- On create/update, send `media_path`: a value the server handed you from an upload endpoint, or a picked GIF's absolute `url`.
- `media_url` is computed fresh on every read and is safe to use as an `<img>` / `<video>` `src`.

**Colours:**
- `color_start` alone gives a solid colour.
- `color_start` + `color_end` gives a gradient.
- `color_end` without `color_start` is a 422.

### 1.2 Comment

```jsonc
{
  "id": 10,
  "announcement_id": 1,
  "user_id": 9,
  "body": "string or null",
  "media_url": "... or null",        // read-only, same rule
  "media_type": "image | gif | null",  // comments never have video
  "likes_count": 2,
  "liked_by_me": false,
  "user": { "id": 9, "name": "Dana" },
  "created_at": "...",
  "updated_at": "..."
}
```

A comment needs at least one of `body` or media. Both empty → 422.

### 1.3 Endpoints

**Announcements:**

| Method | Path | Notes |
|---|---|---|
| GET | `/announcements` | Admin list, always everything. Paginated Laravel `{data, links, meta}`, `?per_page=15` |
| POST | `/announcements` | Create (body below) |
| GET | `/announcements/{id}` | One announcement |
| PUT | `/announcements/{id}` | Partial update: send only changed fields |
| DELETE | `/announcements/{id}` | Also deletes its own uploaded media file (never a picked GIF) |
| GET | `/announcements/visible` | Currently active (`is_active` + inside the window) for this user, with `seen` / `liked_by_me` / `likes_count`. Polling-friendly tier |
| GET | `/announcements/unseen` | Same filter, only the ones this user hasn't marked seen, **oldest first**. Polling-friendly |
| POST | `/announcements/mark-seen` | `{ "announcement_ids": [1, 2, 3] }` |

**Create/update body** (all optional except `title` and `body` on create):

```jsonc
{
  "type": "general",
  "title": "string",
  "body": "string",
  "version": "string|null",
  "is_active": true,
  "is_pinned": false,
  "starts_at": "2026-11-20T00:00:00Z",      // nullable
  "ends_at": "2026-11-21T00:00:00Z",        // nullable, must be >= starts_at
  "media_path": "announcements/media/<uuid>.png",   // or a picked GIF's absolute url
  "media_type": "image | gif | video",
  "media_width": 1280,                      // video only
  "media_height": 720,                      // video only
  "media_duration_seconds": 42,             // video only
  "color_start": "#ff6b6b",
  "color_end": "#4ecdc4"
}
```

**Media.** Each of the three options below gives a `media_path` (and `media_type`) to use in create/update.

1. **Image or self-made GIF**:
   - Request: `POST /announcements/media/image`, multipart field `media`; jpg / jpeg / png / webp / gif, **10 MB max**.
   - Response: `{ media_path, media_url, media_type: "image" | "gif" }`.
   - Show `media_url` as the preview; send `media_path`.
2. **GIF picker** (Giphy, proxied, no API key on the client):
   - `GET /announcements/media/gifs/trending?limit=24&offset=0`
   - `GET /announcements/media/gifs/search?q=celebrate&limit=24&offset=0`
   - Response: `{ data: [ { id, preview_url, url, width, height } ] }`.
   - Use `preview_url` for the grid. When the user picks one, send its `url` as `media_path` with `media_type: "gif"`. It's never downloaded server-side.
3. **Video, chunked:**
   1. **Init.** `POST /announcements/media/video/uploads` with `{ total_chunks, total_size, original_filename }`, which returns `{ upload_uuid, total_chunks }`.
      - It answers 422 when `total_size` is over the server limit or the extension isn't mp4 / mov / webm. Check this **before** slicing.
      - **Never generate your own `upload_uuid`.**
   2. **Chunks.** `POST /announcements/media/video/uploads/{upload_uuid}/chunks/{chunkIndex}`, multipart:
      - `chunk` (blob), plus optional `width`, `height`, `duration_seconds`. Send these on any one chunk; they're remembered server-side.
      - Chunks may go in any order.
      - Each response is `{ status: "pending", received, total }` until the last chunk arrives. That one returns `{ status: "complete", media_path, media_url, media_type: "video", file_size, width, height, duration_seconds }`.
      - Send `media_path` + `media_width` / `media_height` / `media_duration_seconds` on create/update.
   3. **Cancel.** `DELETE /announcements/media/video/uploads/{upload_uuid}`. Optional: an abandoned upload is cleaned up after an hour anyway.

**Comments:**

| Method | Path | Notes |
|---|---|---|
| GET | `/announcements/{announcement}/comments` | Paginated, oldest first, `?per_page=15` |
| POST | `/announcements/{announcement}/comments` | `{ body?, media_path?, media_type?: "image" \| "gif" }`, at least one of body / media. No video |
| DELETE | `/announcements/announcement/comments/{comment}` | Only the author (403 otherwise). See open question 1 about the path |

**Likes.** One toggle: call it to like, call it again to unlike. The response is the resulting state, `{ liked, likes_count }`.
- `POST /announcements/{announcement}/like`
- `POST /announcements/announcement/comments/{comment}/like`

### 1.4 Settings, polls, mentions, reports (backend update, 2026-12-03)

Source: the backend's `FRONTEND_API_GUIDE` + `ANNOUNCEMENTS_FRONTEND_CHANGES` (2026-12-03). Nothing older needed migrating: we never built `notify_channels`, `results_visibility` or the old report routes.

**Settings.** Every announcement carries `settings: { notify_enabled, comments_enabled, likes_enabled, mentions_enabled, show_likes_count }`. A missing setting means `true`. Create sends all five; update sends only the changed keys.
- `likes_enabled` false: no like button on the post or its comments.
- `comments_enabled` false: the thread stays readable, and the composer is replaced by a "Comments are off" note (the server answers 403 on a new comment).
- `show_likes_count` false: `likes_count` is left out of `visible` / `unseen`, and the like button shows no number (never "0").
- The admin list (`GET /announcements`) always has every count: `likes_count`, `comments_count`, `views_count`, `poll.total_voters`.

**Polls.** `poll` is `null` or `{ id, question, allow_multiple, min_choices, max_choices, show_results, show_results_before_vote, show_voters, allow_vote_change, closes_at, is_closed, can_see_results, total_voters, my_option_ids, options: [{ id, label, position, votes_count }] }`. When `can_see_results` is false, `total_voters` and every `votes_count` are `null`.
- Create / update send `poll: { question, options: [{label}], min_choices, max_choices, show_results, ... }` (2-10 options, question up to 500 chars, option up to 200). `poll: null` removes it. Once someone has voted, the options can't change.
- `PUT /announcements/{id}/poll/vote` with `{ option_ids: [...] }` votes (or changes the vote); `DELETE` removes it. Both answer with the new poll object. A 422 on `option_ids` means closed, too many / too few, or changes not allowed.
- `GET /announcements/{id}/poll/voters?option_id=&page=&per_page=` lists the voters when `show_voters` is on and the results are visible (403 otherwise).

**Mentions.** A mention is plain `@Name` text in the body / comment, plus `mention_user_ids: [...]` (max 10) in the create / update / comment body. Responses carry `mentions: [{ id, name }]`.
- `GET /announcements/mentions/users?q=&limit=` is the @ picker search (q 1-100 chars, limit up to 20).
- The mentioned person gets a mention notification whose `data` has `announcement_id` (and `comment_id` for a comment mention).

**Reports (admin).**
- `GET /announcements/reports/overview?from=&to=&store_id=`: totals by status, engagement sums, top posts.
- `GET /announcements/reports/{id}?from=&to=&store_id=&per_page=`: one post's summary, poll results and six paged lists (`viewers`, `unseen`, `likers`, `comments` (+ top commenters), `voters`, `not_voted`).
- Add `list=<name>&page=` to get one page of one list (`option_id` filters the voters). Add `format=csv` (with `list`) to download that list as a CSV file.

### 1.4b Must-read and attached files (backend update, 2026-12-16)

- **`settings.require_reading`** (boolean, default true; missing = true: a post with no stored value keeps its reading rules). The composer starts a NEW post with it OFF (user-requested 2026-12-24) and always sends the value. Sent inside `settings` on create / update. Off: the forced popup has no lock at all, "Got it" works at once.
- **`POST /announcements/media/document`**: multipart field `file` (pdf, doc, docx, xls, xlsx, csv; 25 MB by default) → 201 `{ path, url, name, mime_type, size_bytes }`. Local route: `app/api/announcements/media/document/route.ts`.
- **`attachments`** on every announcement: `[{ id, name, mime_type, size_bytes, download_required, url }]` in display order (missing on old data = `[]`).
- Create / update take `attachments` = the COMPLETE list in order; each item is `{ id, download_required }` (existing) or `{ path, name, download_required }` (new upload). On update, leaving the key out keeps the files; the app sends the full list whenever anything about them changed (`buildUpdatePayload`).

### 1.4c Course announcements: action button, free-text types, targeting

- **`action_label` / `action_url`** (both nullable): a primary button on the popup card, the feed post and the compact row. `action_url` is an app path without the locale (`/dashboard/courses/123`, opened with the router as `/${locale}${path}`) or an absolute `https://` address (new tab, `noopener`). Anything else is dropped when reading (`normalizeAction`, `lib/announcements/action.ts`). In the popup the button obeys the same lock as "Got it" (`require_reading`), then marks the post seen like "Got it" and navigates. The composer's "Button" section sends both or neither (link must start with `/` or `https://`).
- **`type`** is free text; course announcements carry the course type's name ("Courses", "Meeting"...). Known types keep their translated label and icon; any other text is shown as it is with a neutral icon (`typeMetaOf`: graduation cap for course / training, clock for meeting, megaphone otherwise). The feed's type filter lists the known types plus the distinct types in the loaded feed (`typeKeyOf`, case-insensitive).
- **`targeted`** (boolean): shown only to specific people; the feed marks it with a "For you" chip.

### 1.4d Author, replies, admin comment delete (backend update, 2026-12-21)

- **`author: { id, name } | null`** on every announcement (and on the report's `announcement`): who posted it. Null for older posts and ones made by another system, and then nothing is shown. Shown as "Posted by …" on the feed post and the popup (`shared/announcement-author.tsx`), "by …" on the admin row and the report header.
- **Replies, one level deep.** A comment has `parent_id` (null for a comment on the post) and `replies_count`. The thread list holds only top-level comments; replies come from `GET /announcements/announcement/comments/{id}/replies` (paged, oldest first; BFF `app/api/announcements/[id]/comments/[commentId]/replies`). A reply is a normal comment POST with `parent_id`; a reply to a reply is sent with the top comment's id and @mentions the person answered. The store keeps `replies[parentId]` next to `threads`; posting / deleting a reply updates the parent's `replies_count` and the post's `comments_count` (deleting a comment takes `1 + replies_count` off). UI: `comments/comment-replies.tsx` ("View N replies", Load more, the reply box), the item's Reply button, and the composer's reply mode (`parentId`, own sending / error state, Cancel / Escape).
- **Admin delete.** `DELETE /announcements/admin/comments/{id}` (BFF `app/api/announcements/admin/comments/[commentId]`) deletes anyone's comment or reply with its replies. The Delete button shows on other people's comments when `canAccessRoute({ service: "Notifications", method: "DELETE", path: "/announcements/admin/comments/1" })` allows it (super admins always; others need a pizzasys rule on that route), and confirms with the writer's name. The backend refuses the route when pizzasys has no rule for it (it is never open by default).
- **Reply notification** `announcement.comment.reply` with `data: { announcement_id, comment_id (the reply), parent_id, replied_by }`. Any notification with `data.parent_id` deep-links to `?announcement=A&comment=PARENT&reply=ID`: the thread finds the parent, then its replies open and page until the reply is found, scrolled to and ringed.

### 1.4e A question on a post, and linking a course (backend update, 2026-12-28)

Source: the backend's `FRONTEND_QUESTION_AND_COURSE_LINK.md` (re-issued the same day with the Required / Optional choice added, `(1)` in Downloads).

**Question.** `question` is `null` or `{ id, text, required, my_answer, answered_at, answers_count? }` on every announcement response (`answers_count` only on the admin list / create / update). One question per post (with or without a poll), **Required** (the server default; a missing `required` is read as true) or **Optional** (the composer starts a NEW question as Optional, the Required box off: user-requested 2026-12-28), one answer per person (10-2000 characters, trimmed), editable, never deletable by the reader. Only a required question holds anything back; an optional one is just a box.
- Create sends `question: { text, required }` (text 5-500 characters, a 422 lands on `question.text`; `required` must be a boolean, a 422 lands on `question.required`). Update: leave the key out to keep it, send `{ text }` to change the text and `{ text, required }` when the Required box changed (the server wants `text` every time; the answers are kept), send `question: null` to remove it (every answer is deleted: the composer confirms first, "Remove the question and its N answers?"). `buildQuestionUpdate` in `lib/announcements/question-form.ts` decides which.
- `PUT /announcements/{id}/question/answer` with `{ answer }` answers or edits; the reply is the bare question object. 422 `errors.answer[0]` is shown under the box; a 404 says "This announcement is no longer available" and drops the post from the feed and the popup queue. BFF: `app/api/announcements/[id]/question/answer` (length is left to the server so its 422 reaches the box).
- `GET /announcements/unseen` now returns a post when it is unseen OR its REQUIRED question is unanswered (a seen, unanswered one comes back `seen: true` with `my_answer: null`); an optional question never brings a seen post back. The store keeps such posts in the popup queue (`questionNeedsAnswer`) and in the feed as full posts, never as compact rows.
- **No post twice, no post back after "Got it" (2026-12-29, `lib/announcements/lists.ts`, tested in `lists.test.ts`).** Every list the store fills (feed, admin page, popup queue, load-more merge) goes through `uniqueById` (the first row of an id wins), so a server that repeats an id can never draw a post twice. The popup queue (`unseenQueueOf`) and the feed (`feedItemsOf`) also know WHEN the server confirmed each "Got it" / mark-seen of this page session (`seenAckedAt` in the store) and when each list request was SENT: an `unseen` answer whose request left before the confirmation was worked out before the server knew, so it can no longer put the closed post back in the queue (or flip it unread in the feed). A post whose REQUIRED question is unanswered still comes back on purpose (the rule above). Two rows with the same title in the admin list are two posts with two ids (e.g. a test post created twice), not a reading mistake: check the ids and the creation times in the response.
- Reports: `GET /announcements/reports/{id}` has a `question` block (`audience_count`, `answers_count`, `not_answered_count`, `answer_rate`, `answers` and `not_answered` paged lists), `summary.question_answers`; `/reports/overview` has `engagement.question_answers`. `?list=answers|not_answered` pages them, `format=csv` downloads them; `list=` on a post without a question is a 404. The admin row shows "N answers".

**Link a public course.** No new field: the post's existing button carries it, `action_label: "Open course"` and `action_url: "/dashboard/courses/{id}"`.
- The picker lists `GET course-library?search=&per_page=20&page=` (Toolbox, through the Courses BFF; `useCoursePicker` accumulates pages, `COURSE_PICKER_PAGE_SIZE` 20, search debounced 300 ms) and is hidden when the server has no library (`usePublicCourses() === "no"`).
- A button whose address matches `^/dashboard/courses/(\d+)/?$` (with or without a locale prefix; `courseIdFromActionUrl` in `lib/announcements/course-link.ts`) shows as "Linked course" with Change / Remove, and the free label / address fields are hidden. Remove sends the usual empty pair, which the pair rule turns into `null`/`null`. The title is not stored: it is what was just picked, else looked up in the library (`useLibraryEntry`), else "Course #7". Typing the address by hand never flips the fields into the card mid-typing.
- Opening the course by someone who has not started it lands on the existing Start-course screen (`JoinCourse`); nothing auto-starts it (user-confirmed 2026-12-28).

### 1.4f Post for specific people and the author's bell (backend update, 2026-12-28)

Source: the backend's `FRONTEND_AUDIENCE_AUTHOR_BELL_PUSH.md`. Backend branch ready on NotificationsPizza `testing`; the `recipients` route answers 401 (present) unauthenticated. Checked in the browser against a MOCKED backend only (see the rules below).

**Audience.** `audience: "everyone" | "users"`, `audience_locked` (boolean) and `recipients_count` (admin list / create / update only) on the announcement.
- Create: send `audience: "users"` + `recipient_user_ids` only for specific people; "everyone" sends nothing (the server default). The author is added by the server, so the client never puts them in the list (`cleanRecipients` drops them); since 2026-12-29 they may opt out with "Include me" (§1.4h).
- Update: `recipient_user_ids` is the FULL new list (anyone missing loses access). `audience: "users"` + ids turns an Everyone post into a people post, `audience: "everyone"` turns it back, and a key left out changes nothing. `audienceUpdateFields` (`lib/announcements/audience.ts`) sends the list only when the set really changed and the saved list was actually loaded (`recipientsSaved !== null`), so saving an untouched post never rewrites who sees it.
- `audience_locked` (Courses posts): read-only. The composer shows "Managed by Courses" with the count and sends nothing about audience; a 422 on `audience` would be the server refusing a change anyway.
- 422 fields: `recipient_user_ids` (empty "Pick at least one person.", an unknown id, more than 500, a list on an everyone post) and `recipient_user_ids.N` (a duplicate) both land on the Audience section (`composer-draft.ts`), `audience` on the same one. The client checks empty and >500 first (`audienceProblem`, `RECIPIENTS_MAX` = 500), but only when the list is known.
- Picking people: the existing `GET /announcements/mentions/users?q=` through `useMentionSearch` (the author is filtered out of the results). Editing a people post loads the names with `GET /announcements/{id}/recipients?per_page=50&page=N` (A to Z, the author included, paged: `announcementService.listRecipients` loops the pages, at most `ceil(501/50)+1`, and fails as a whole; BFF `app/api/announcements/[id]/recipients`; hook `useAnnouncementRecipients`). While the names load the picker is disabled and Save is blocked (a half-loaded list would be saved as the whole list); on failure there is a Try again button and "0 people picked" is NOT shown.
- Admin row: a "N people" chip (people posts) or "Managed by Courses" tooltip when locked.
- `targeted` (the "For you" chip of course / meeting posts) is a different thing and is NOT derived from `audience`.

**Author bell.** `announcement.comment.new` (somebody commented on MY post) gets the speech-bubble icon (`notification-visuals.ts`, purple, like the reply). Routing needed no change: `getAnnouncementNotificationHref` already follows `announcement_id` + `comment_id` (and `parent_id` when a reply); tests in `lib/announcements/replies-author.test.ts`.

**Browser push (Firebase).** The same guide also describes browser push (`POST` / `DELETE /notifications/push-tokens`). It is NOT in this frontend: it was built and parked on 2026-12-28 and taken out again before it was ever tried against a real server (Firebase was not live). When it comes back, start from the local branch `saved/firebase-push-2026-12-28` and its `docs/PUSH-NOTIFICATIONS.md`.

### 1.4g Post by role (backend update, 2026-12-28)

Source: the backend's `FRONTEND_ROLE_AUDIENCE.md` (backend branch `announcement-roles`). A third audience, **By role**: everyone who holds the picked roles, optionally only in some stores. Built against a MOCKED backend; the two picker routes are not confirmed on the testing server.

- **On the post:** `audience: "everyone" | "users" | "roles"`, `audience_roles: string[] | null` (A–Z, "roles" posts only), `audience_store_ids: string[] | null` (`[]` = all stores), `recipients_count` (the people it reaches right now, author included: admin list / create / update). The normalizer gives `audience_roles` / `audience_store_ids` as lists on a "roles" post and `null` on the others; anything unknown reads as "everyone".
- **Rules the server keeps:** 1–20 roles, stores optional (none = all stores, and someone who holds the role for ALL stores counts in any store), the author is included unless they left themselves out ("Include me", §1.4h), and the audience FOLLOWS THE ROLES LIVE (someone who gets the role later sees the post and gets the bell, someone who loses it gets a 404). Nothing to do on the client; there is no list of people to keep.
- **Pickers (admin only, a 403 says "You can't choose roles."):** `GET /announcements/audience/roles` → `data: [{ name, users_count }]`; `GET /announcements/audience/stores?role[]=A&role[]=B` → `data: [{ id, users_count }]` where `id` is the pizzasys store CODE (names come from the user's store list, `overviewStores`; else the code is shown). BFF `app/api/announcements/audience/roles` and `.../stores` (the key is forwarded exactly as `role[]`, at most 20, each 1–255 characters, `invalidAudienceStoresQuery`); service `listAudienceRoles` / `listAudienceStores` (the query is built by hand: `role[]=…` repeated is the one spelling the server reads); hooks `useAudienceRoles` and `useAudienceStores` in `lib/hooks/use-audience-options.ts` (roles asked when the picker opens; stores reloaded 250 ms after the ticked roles settle, nothing asked while no role is ticked; the previous answer stays on screen while the next loads).
- **Composer:** the third radio "By role" (`composer/audience-fields.tsx`, arrow keys walk Everyone → Specific people → By role) opens `composer/audience-roles.tsx`: a checkbox list of roles with their counts (search from 8 rows, the 21st role is disabled), then the optional stores list (name + store number + count, "Clear stores"), one summary line ("2 roles · all stores"). Whatever is ticked stays visible even when the server's list no longer has it (a "no one has this role now" row): the picker never changes the audience behind the admin's back.
- **Create** sends `audience: "roles"`, `recipient_roles` and `recipient_store_ids` only when some store is ticked. **Edit** fills the form from the post itself (no extra request) and sends only what changed (`audienceUpdateFields`, tested in `audience.test.ts`): changed roles → `recipient_roles` (stores kept), changed stores → `recipient_store_ids` (`[]` = back to all stores), another kind → roles sends `audience: "roles"` + roles (+ stores when ticked), roles → people / everyone sends `audience` (+ the full people list). The same sets in another order are not a change.
- **Errors:** our own check says "Pick at least one role." / "Pick N roles or fewer."; the server's 422 on `recipient_roles`, `recipient_roles.N`, `recipient_store_ids` or `audience` (for example "Nobody has these roles: …") lands under the audience section.
- **Admin row:** a tag chip "Store Manager, Shift Lead · 42 people"; its tooltip lists the stores (names where known) or "All stores".
- A Courses post (`audience_locked`) stays read-only here too ("Managed by Courses").

### 1.4h Include me (backend updates, 2026-12-29)

Sources: the backend's `FRONTEND_ALL_NEW_UPDATES.md` part 1 (people and role posts) and `FRONTEND_INCLUDE_ME_EVERYONE.md` (Everyone posts too). Built against a MOCKED backend only.

- **The field:** `include_author` (boolean) is on every announcement response and on create / update. Left out on create = `true`; left out on edit = unchanged. A response without it (older server, older post) reads as `true` (`normalizeAnnouncement`).
- **What `false` means:** the author is NOT one of the recipients. The post is not in their feed or popup, they get no "New" / "Updated" bell, and they are not counted in `recipients_count` / the report (`audience_count`); they can still open it from the manage page, comment, like and answer, and they still get the bell when someone comments. It always wins: picking yourself in the list, or holding the role (now or later), does not add you back. Everyone else sees the post as usual.
- **Composer:** one checkbox "Include me (I see it in my feed)" at the end of `composer/audience-fields.tsx`, under the audience options (and under the people / roles pickers). It shows for **EVERY audience, Everyone included** (since `FRONTEND_INCLUDE_ME_EVERYONE.md`); only a Courses post (`audience_locked`, read-only card) has none. **UNTICKED by default** (user-requested 2026-12-29; the backend's own default is still `true`, so the choice is always SENT on create). Unticked, a line explains what it means. The form field is `includeAuthor`; an edit fills it from the post with no extra request, whatever its audience (`formStateFromAnnouncement`).
- **Wire (`audienceCreateFields` / `audienceUpdateFields`, tested in `audience.test.ts`):** create ALWAYS sends `include_author` (`true` or `false`), for every audience (an Everyone post carries it with no audience keys). An edit sends it only when it differs from the stored value, on its own if nothing else changed (the guide's `PUT { "include_author": true }`), for every audience too, and together with `audience: "everyone"` when a post is moved to Everyone with the box changed. A key left out on an edit means "no change", so an untouched switch sends nothing and an edit that changes nothing stays an empty payload ("No changes"). A Courses post sends nothing. A 422 on `include_author` shows under the audience section.
- **Badges:** the composer's live preview says "Not in your feed" (instead of "For you" on a targeted post) whenever the box is unticked, on any audience but a Courses post (which has no box); only the preview (`preview` flag of `announcement-post.tsx`, `notInFeed`) ever draws it: in the real feed `include_author` is a property of the post, and a recipient must not read it as their own. The admin list shows an "Everyone · not me" chip (`admin-row.tsx`) on an Everyone post whose author left themselves out.
- **Not known:** nothing open for this part. (Earlier question "what does the author see when an unticked post is moved to Everyone" is answered by the new guide: the switch now applies to Everyone, so it just keeps its value.)

### 1.4i Permissions (pizzasys, 2026-12-29)

The backend's `NotificationsAuthRulesSeeder` ties the roles and stores pickers, the reports and the video upload to the permission `manage announcements`. **No frontend change:** the admin view opens only when `canAccessRoute({ service: "Notifications", method: "POST", path: "/announcements" })` allows it (`app/[locale]/(dashboard)/dashboard/announcements/page.tsx`), and those four things exist only inside it (composer, admin row, report pages). Someone who passes that gate without the permission gets a worded 403: "You can't choose roles." in the picker, the locked card on the report pages, "You don't have permission to do that." elsewhere. Open to check with the backend: that the seeder gives `POST /announcements` and `manage announcements` to the same roles. Likes, polls, questions, comments, mention search, image upload and GIFs need no permission and are not behind the admin gate.

### 1.5 Errors (standard Laravel shapes)

- **422** validation: `{ message, errors: { field: [msg] } }`.
  - An unknown or expired `upload_uuid` also comes back as 422 with a message. Treat it as "restart from init".
- **401**: missing or expired token, **or** the user isn't synced into the Notifications service yet.
- **403**: e.g. deleting someone else's comment.
- **404**: record not found.
- **429**: rate-limited, with a `Retry-After` header. `visible`, `unseen` and the GIF endpoints are on a more generous tier.

---

## 2. Frontend map

| Layer | Files |
|---|---|
| Types | `types/announcement.types.ts` |
| BFF routes | `app/api/announcements/**`, shared helper `app/api/announcements/_lib/proxy.ts` (it holds the one comment-path constant), input checks in `_lib/validate.ts`. New: `[id]/poll/vote` (PUT, DELETE), `[id]/poll/voters`, `mentions/users`, `reports/overview`, `reports/[id]` (JSON through `proxyNotifications`; `format=csv` is streamed by the route itself, because `proxyNotifications` only passes JSON) |
| Services | `lib/api/services/announcement.service.ts` (incl. `vote` / `removeVote` / `listVoters` / `searchMentionUsers`), `announcement-media.service.ts`, `announcement-comments.service.ts`, `announcement-reports.service.ts` (overview, report, one list page, CSV download saved under the server's file name). All bare axios, never `axiosClient`, because a 401 there would log the user out |
| Pure logic | `lib/announcements/` (`errors`, `sanitize`, `colors`, `media`, `retry`, `payload`, `status`, `poll-form` (poll form state, client checks, create / changed-keys update), `mentions` (`@query` at the caret, insert, keep only the ids still in the text, split text into chips), plus `normalize`, the tolerant readers the services use; a missing count stays missing, never 0) |
| Hooks | `lib/hooks/use-announcement-upload.ts` (image + chunked video), `use-mention-search.ts` (250 ms debounce, aborts stale requests, 60 s cache), `use-locale-dir.ts` (pass it as `dir` to Radix Tabs, which otherwise write `dir="ltr"` and flip tables and arrow keys in Arabic) |
| Stores | `lib/store/announcement.store.ts` (feed / admin / unseen-queue slices, like intents, poll votes: one request per poll, the poll is replaced by the server's answer and never recounted, a 404 drops the poll), `lib/store/announcement-comments.store.ts` |
| Page | `app/[locale]/(dashboard)/dashboard/announcements/page.tsx`: the header with the User / Admin switch (admin only, gated by the `POST /announcements` rule), `?view=admin` and `?announcement=ID` in the URL (inside a Suspense boundary), the Create button, and the composer (loaded with `next/dynamic` on first use) |
| UI: shared | `components/announcements/shared/` (`type-meta` is the ONE type → icon / colour table, `announcement-error-alert` with its live Retry-After countdown, `relative-time`, `scroll-in-dialog`, `use-media-query`), `kit.ts` (barrel; importing it pulls in the editor, so display surfaces import from the files directly) |
| UI: display | `display/` (`accent-frame` masked ring, `accent-title`, `announcement-media`, `announcement-body` (mention chips), `reactions-bar`, `media-lightbox`, `poll-card` (radios / checkboxes, result bars, vote / change / remove, inline 422), `poll-voters-dialog`) |
| UI: mentions | `mentions/` (`mention-picker`: `useMentionPicker` + `MentionSuggestions`, a popover list driven by the host's keys so focus never leaves the textarea / editor; `mention-text`: comment text with chips and links) |
| UI: comments, pickers, editor | `comments/` (thread, item, composer), `pickers/` (Emoji \| GIF `expression-panel`, `emoji-picker`, `gif-picker`, `accent-color-picker`), `editor/` (Tiptap `announcement-editor`, `media-field`) |
| UI: feed | `feed/` (`announcement-post` is the one post, also used by the composer's live preview with `preview`; `announcement-feed` is the user view: All / Unread chips, Mark all as read, the `?announcement=` scroll-and-ring; `post-skeleton`) |
| UI: files | `display/announcement-attachments.tsx` (the file rows in the popup, the feed post and the composer's preview), `composer/attachments-field.tsx` (Add file, per-row "Must download" switch, upload progress), `lib/hooks/use-announcement-attachments-upload.ts` (many uploads at once, one row each), `lib/announcements/attachments.ts` (extensions, 25 MB check, icon kind) |
| UI: question + course link | `display/question-card.tsx` (the reader's box: Required mark, counter, Send / Edit / Save, the server's 422), `composer/question-fields.tsx` (checkbox + text, the "remove and delete N answers" confirm), `composer/course-link-field.tsx` + `composer/course-picker-dialog.tsx` (the linked-course card and the searchable list with Load more), `lib/hooks/use-course-picker.ts`, `lib/announcements/question-form.ts` and `course-link.ts` (pure, with `*.test.ts` next to them: run `npx tsx --test lib/announcements/*.test.ts`) |
| UI: audience | `composer/audience-fields.tsx` (Everyone / Specific people / By role, search, chips, count, the "Include me" checkbox, locked block, names loading / error), `composer/audience-roles.tsx` (roles + stores checkbox lists), `lib/hooks/use-audience-options.ts`, BFF `audience/roles` + `audience/stores`, `lib/announcements/audience.ts` (pure: validation, create / update fields; `audience.test.ts`), `lib/hooks/use-announcement-recipients.ts`, section "Who can see it" in `composer-form.tsx` |
| UI: composer | `composer/` (`announcement-composer-dialog` is the ONE dialog for create + edit; `composer-form` the form column, with the Poll and Interactions (settings) sections and the editor's @ picker; `poll-fields` the poll editor; `composer-preview` the live preview; `composer-draft` the pure helpers: field mapping (`poll.*` / `settings.*` / `mention_user_ids*` 422 keys go to a visible field), first-error field, draft post) |
| UI: popup | `announcement-onload-popup.tsx` is a thin shell mounted in the dashboard layout: it calls `loadUnseen()` once and `next/dynamic`-loads `popup/announcement-popup-card.tsx` when the queue is non-empty. The card is the forced, queued popup (`mode="queue"`) and the admin's Preview (`mode="preview"`: dismissible, nothing marked seen) |
| UI: admin | `admin/` (`announcement-admin-list`: the reports overview on top, status tabs with counts of the loaded items, title search, Load more, the delete dialog and the Preview; `admin-row`: views / comments / likes counts, poll chip, Report action) |
| UI: reports | `reports/` (`reports-overview`: totals + top posts, hides itself on 403 / 404; `announcement-report-view`: filters (dates, store), summary tiles, poll results, six tabbed lists; `report-table`: one server-paged table with its own pager and CSV button). Page: `app/[locale]/(dashboard)/dashboard/announcements/reports/[id]/page.tsx` |
| Deep link | `getAnnouncementNotificationHref` in `lib/notifications/notification-routing.ts`: an `announcement.*` notification carrying `announcement_id` opens `/{locale}/dashboard/announcements?announcement=ID`, plus `&comment=ID` from `data.comment_id` (for a reply: `&comment=PARENT&reply=ID`, from `data.parent_id`). The post then opens its thread, loads pages until it finds that comment (up to 10 pages), scrolls to it and rings it, or says it couldn't be found |
| Emoji data | `public/emojibase/` (vendored, because CSP `connect-src 'self'` blocks the jsdelivr CDN frimousse defaults to) |

### Rules worth knowing

**Body HTML.** It is always rendered through `renderAnnouncementHtml` (`lib/announcements/sanitize.ts`):
- DOMPurify with a tag allowlist.
- `style` is reduced to colour / background-colour / text-align.
- Links are http / https / mailto / tel only, and open in a new tab with `rel="noopener noreferrer nofollow"`.
- Bare URLs are linkified, but never inside `a` / `code` / `pre`.
- Never `dangerouslySetInnerHTML` a raw body.

**Mentions in the body.** `renderAnnouncementHtml(html, mentions)` wraps each known `@Name` in `<span class="ann-mention">` AFTER sanitizing, on text nodes only (never inside `a` / `code` / `pre`), longest name first. The chip style is in `app/globals.css`. Never write an at-sign followed by a word inside a CSS comment in `globals.css`: the CSS build reads it as an at-rule and silently drops the next rule.

**Comments.** They are plain text, linkified into React nodes, with mention chips (`MentionText`). Never HTML.

**Vote before read.** A post with an open poll the user hasn't answered (`pollNeedsVote` in `lib/announcements/poll-form.ts`: a poll, no `my_option_ids`, not `is_closed`, `closes_at` not past) can't be marked as read:
- The feed's "Mark as read" stays visible but `aria-disabled`, says "Vote in the poll first", and a click brings the poll into view with a ring.
- "Mark all as read" marks the others and says (toast) how many wait for a vote.
- After a vote, "Change vote" is shown only once a DIFFERENT pick is made.

**Answer before read.** A post whose REQUIRED question this user has not answered (`questionNeedsAnswer`: a question with `required`, no `my_answer`) works like an open poll, and more. An optional question locks nothing: no hint, "Got it" and "Mark as read" work as usual, the card just says "Optional":
- The feed's "Mark as read" stays visible but `aria-disabled`, says "Answer the question first", and a click brings the question into view with a ring; "Mark all as read" skips these posts too (its toast counts polls and questions together).
- In the forced popup "Got it" (and the action button) stay locked with "Please answer the question to continue" until it is answered. Unlike the reading rules this holds even with `require_reading` off and for targeted posts; only the admin's Preview and the people who may write announcements (below) are free. A 403 on the answer clears the lock (`onRejected`), so a question nobody may answer never traps anyone. After answering, the person still presses "Got it" (that marks the post seen and moves to the next one).

**People who may write announcements never owe an answer (2026-12-30, frontend only, guide `FRONTEND_QUESTION_SKIP_FOR_MANAGERS.md`).** Same `exempt` as the poll vote: `canAccessRoute(WRITE_ANNOUNCEMENTS_ROUTE)` = Notifications `POST /announcements` (`lib/announcements/reading-rules.ts`), decided by pizzasys (a super admin always passes), never by a role or permission name. Read through `useCanWriteAnnouncements()` / `canWriteAnnouncementsNow()` (`lib/hooks/use-can-write-announcements.ts`). Everyone can still answer, a manager too (the question card stays); what changes is that nothing is held back for an exempt reader:

| Creator chose | Normal reader | Exempt reader (may write announcements) |
|---|---|---|
| Required | answers before "Got it" / "Mark as read"; the post comes back until answered | "Got it" and "Mark as read" work at once; the post never comes back |
| Optional | can skip | can skip |

- `questionNeedsAnswer(post, { exempt })` returns false for an exempt reader. Every place that asks it passes `exempt`: the "Got it" lock (`useGotItLock`, the "answer" reason uses `!exempt`, NOT `enabled`: `enabled` is also off when `require_reading` is off and for targeted posts, which must still hold a normal reader because the server keeps sending the post until they answer), the popup queue (`unseenQueueOf(items, { …, exempt })` and `loadUnseen`: the server's `/unseen` also returns SEEN posts whose required question is unanswered, an exempt reader drops them), `loadFeed`'s sync that takes seen posts out of the queue, and the feed ("Mark as read", "Mark all as read", the post that stays open, `answerFirst`).
- After an answer, nothing changes for an exempt reader but the answer being saved: they still press "Got it" (which marks the post seen).
- Test as a normal reader (cannot skip, the post comes back until answered) and as a super admin ("Got it" works at once, the post does not come back).

**"Got it" lock (forced popup only, `useGotItLock` in `popup/announcement-popup-card.tsx`).** "Got it" unlocks once, in this order:
0. Nothing of this post is being SENT (2026-12-29): while an answer or a poll vote is on its way (`questionPending` / `pollPending` in the store, from the click until the server replied) "Got it" and the action button are locked with "Sending your answer…", for everyone and whatever the reading rules say. An OPTIONAL question holds nothing else, so without this a reader could press "Got it" in the middle of "Send answer" and leave before it was saved. A failed send unlocks again and shows its error under the question.
1. The open poll is answered. A vote the server refuses for good (422 / 403, `PollCard`'s `onVoteRejected`) or a removed poll clears this, so nobody is trapped.
2. A video has been played to its end.
3. The scroll box has been at its end (kept once reached).
4. Every attachment with `download_required` has been clicked (opened) in this popup (`requiredAttachmentIds`; a file with no usable link never counts). The attachments list shows a "Required" tag, and a check once opened, only while the lock is on.
5. The card has been on screen for 10 s of visible time.

None of this applies when the post has `settings.require_reading` off, nor to people who can write announcements, nor to targeted posts (`targeted: true`: course / meeting announcements; decided on the client by `readingRulesApply` in `lib/announcements/reading-rules.ts`, whatever their `require_reading` says).

**New announcements for people already in the dashboard (`lib/announcements/arrival.ts`).** Only the first dashboard load of a page session (per user) opens the popup directly. After that, an announcement (realtime `announcement.created` / `announcement.updated`, targeted ones included) first shows the arrival notice (`arrival/announcement-arrival-notice.tsx`) from the moment it arrives: a countdown of 5 min plus up to 1 min of spread, a bar and "Open now"; several arriving together share one card, one countdown and a "+N more". Nothing counts down to an opening while the tab is hidden, and a late return gets at least 10 s of notice. Notifications missed while the socket was down are caught up from the unseen list (`catchUp` in `lib/store/announcement-arrival.store.ts`) when the dashboard shell mounts again, when the socket reconnects and when the tab comes back after 5 min or more hidden; they get the same notice. Marking one read in the tab takes it off the notice.

The button stays focusable (`aria-disabled`); a press while locked scrolls to what is missing. A fill grows over the 10 s, and one hint line says what it waits for; screen readers hear the reason once, not every second. The admin's Preview is never locked.

**One post per click (2026-12-29).** The composer's save (`submit` in `composer/announcement-composer-dialog.tsx`) is locked by a ref the moment it starts, and stays locked after a SUCCESSFUL save (`completed`: the button keeps saying "Posting…" until the dialog is gone). Before, `finally { setSaving(false) }` switched the button back on while the dialog was still fading out, so one more click created the announcement a second time. Only a failed save (or a refused check) opens the door again. The same lock covers Ctrl+Enter and an edit's save.

**Popup width (2026-12-29).** The Core `DialogContent` is a one-column `grid`, and an `auto` column grows to its widest unbreakable content: a post with a long file name (the attachment row's `truncate` text can't wrap) made the card wider than the dialog, so text, poll and the footer buttons were cut off on the right. `PopupShell` pins the column (`grid-cols-[minmax(0,1fr)] *:min-w-0`) and sets `overflow-visible` (the default in `globals.css` makes every dialog scroll, which put scrollbars beside the card and clipped its glow; the card already caps its own height). Keep both if the shell changes.

**Pickers.** The report's store filter and both voter-option filters use the shared `SearchableSelect` (search + fixed 240px list), like the rest of the app.

**Mention ids on edit.** The update sends `mention_user_ids` only when the body or the picks changed AND the id set differs, so saving an untouched post never clears its mentions.

**Video uploads.**
- Chunks 0…N‑2 go 3 at a time.
- The **last chunk is sent alone and carries width/height/duration**, so it is the only request that can return `complete`.
- A 422 "unknown upload" on an earlier chunk restarts from init once. On the last chunk it does not, because the file may already be assembled.

**Likes.** An intent model: the UI shows what the user last chose; one request is in flight per item; it's reconciled with the server's `{liked, likes_count}`.

**Video playback.** CSP `media-src` must include the host that serves `media_url` (`next.config.ts`). Images are already covered by `img-src https:`.

---

## 3. Open backend questions

1. ~~Is the comment delete/like path really `/announcements/announcement/comments/{id}`?~~ Yes, confirmed by the 2026-12-03 guide.
2. ~~Can `comments_count` be added?~~ Only the admin list has it (with `views_count`); users' posts still don't.
3. Does PUT accept `media_path: null` / `color_start: null` to clear media or colour?
4. What are the server's video max size and per-chunk body limit?
5. Is a comment's `user_id` the same id as the auth service user? The "Delete" button shows only on my own comments by comparing them.
6. Is `POST /announcements/media/image` the upload to use for comment images?
7. Which host serves `media_url`, and does it support HTTP Range (iOS video needs 206)?
8. The report's `store_id` filter: we send the store's numeric auth id (from the user's store list). Is that the id the server expects, or the store number?
9. The CSV file name comes from the server's `Content-Disposition`, with `announcement-<id>-<list>.csv` as the fallback. Is that fine?
10. The course button's label is stored text (`Open course`), so Arabic readers see it in English. A per-language label would need a backend field.
