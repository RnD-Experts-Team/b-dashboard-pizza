> **Frontend copy, with where each rule lives in this repo.** The text under the line is the backend's note, unchanged
> (received 2026-11-30).
>
> | Note | Where in the code |
> |---|---|
> | §1 the list, loaded when "Add to the calendar" opens | `lib/store/calendar-types.store.ts` (`load`, asked on each open; the list on screen stays while it refreshes) → `calendarToolboxService.listTypes` → BFF `app/api/toolbox/calendar/types/route.ts`; parsing in `lib/calendar/calendar-types.ts` |
> | §1 a Type dropdown with a "none" option | `components/calendar/new-item-form.tsx` (a Select; "No type" first; disabled while loading or with an empty list; a retry link if the list cannot load, since the type is optional) |
> | §2 send `calendar_type_id`, never `category` | `toCreatePayload` in `lib/calendar/toolbox-write.ts` (`calendarTypeId`); no other code sends `category` |
> | §2 a deleted or unknown id is a 422 on `calendar_type_id` | the form says "That type is no longer in the list", drops the pick and asks the list again |
> | §3 showing a type is unchanged | the feed's `extra.category` (the name) → `customTypeOf` in `lib/calendar/feed-map.ts` (our own type names file an event under that type, any other name under Other) |
> | §4 add / rename / delete, super admin only | `components/calendar/types-manager-dialog.tsx` (opened from the "Manage types" row at the bottom of the Type picker and from the page header's "Types"); store actions in `calendar-types.store.ts`; BFF `types/[id]/route.ts` (rename `POST`, delete `DELETE` → 204) |
> | §4 name 1–40 characters, unique ignoring case; 422 `errors.name` | `checkTypeName` checks first; the server's `errors.name` is shown when it still disagrees |
> | §4 rename changes every event's name; delete keeps it on events | rename and delete drop the Toolbox feed cache and bump the calendar's `revision` so every view shows the new names |
> | §4 only when `canAccessRoute(POST /v1/calendar/types)` allows | `useCanManageTypes` in `use-calendar-permissions.ts` (`TYPES_ADMIN_RULE`) |
>
> **Added 2026-12-01 (user-requested, not in the backend's note):** the dropdown always shows the twelve STANDARD types
> the calendar already has — Maintenance, Staff, Cleaning, Dough, Data entry, Inventory, Tasks, My reminders, Sales,
> Birthdays, Team, Company (not "Other") — first, then the super admin's own types after them; only the admin's own can be
> renamed or deleted. This needs the standard types to be rows on the server: see `docs/BACKEND-CALENDAR-DEFAULT-TYPES.md`
> (the request to Toolbox).
>
> | Rule | Where in the code |
> |---|---|
> | the twelve names, in the chips' order (`DEFAULT_TYPES`); each name files under its own chip | `lib/calendar/calendar-types.ts`; `TYPE_ALIASES` in `lib/calendar/feed-map.ts` (now also `Tasks`, `My reminders`) |
> | a server row counts as standard when flagged `is_default` OR named like one | `isStandardType`, `parseType` |
> | the dropdown: "No type", the standard group, then "Custom types"; a standard type the server lacks is disabled | `splitTypes` → `components/calendar/new-item-form.tsx` |
> | the manager: "Custom types" with rename/delete, the standard types shown locked; a standard name is taken | `components/calendar/types-manager-dialog.tsx`; `checkTypeName` |
> | "Add the standard types" (a temporary bridge, super admin's click) | `seedStandard` in `lib/store/calendar-types.store.ts`; it disappears when the server holds all twelve |
>
> **Also 2026-12-01 (user-requested; frontend only, no backend change):** a type the super admin adds shows up with the
> standard types everywhere, not only in the dropdown — it gets its own chip in the type row and its own row in the Filter
> list (after Company, before Other), even with 0 events.
>
> | Rule | Where in the code |
> |---|---|
> | the page loads the types list for everyone and turns the admin's own types into filters | `calendar-page.tsx` (`useCalendarTypesStore`), `customFilterTypes` in `lib/calendar/calendar-types.ts` |
> | an event is filed under its type's chip when its name is on the list; otherwise under Other | `filterKeyOf` (name compared ignoring case, spaces, `_`, `-`); `countByFilter` in `lib/calendar/layout.ts` |
> | chips and Filter rows | `useFilterOptions` in `components/calendar/calendar-filters.tsx` |
> | `filters` is `FilterKey[] \| null`, `null` = every type, so a new type is visible without re-ticking | `lib/store/calendar.store.ts` (prefs v6) |
> | the feed side needs nothing new | `extra.category` (the type's name) is already there; `extra.calendar_type_id` could replace the name match later |
>
> **Also 2026-12-01 (user-requested, frontend only):**
>
> | Rule | Where in the code |
> |---|---|
> | no "Other" chip or Filter row; an event whose type name is not on the list shows under All only | `useFilterOptions` in `components/calendar/calendar-filters.tsx`; prefs v7 in `lib/store/calendar.store.ts` |
> | Data entry is switched off "for now": no events, chip, Filter row or Type entry. Empty `HIDDEN_CATEGORIES` to bring it back | `lib/calendar/types.ts`; `toCalendarEvent` in `feed-map.ts`; `splitTypes` in `calendar-types.ts` |
> | the Type field is a searchable popover whose list scrolls (it replaced a Select that could not) | `components/calendar/type-picker.tsx` |
> | the manager keeps a fixed size: only the list of own types scrolls; search from 7; a new type scrolls into view and flashes; the standard types are folded | `components/calendar/types-manager-dialog.tsx` |
>
> **Also 2026-12-02 (user-requested, frontend only):**
>
> | Rule | Where in the code |
> |---|---|
> | Delete without a confirm box: one click arms the bin ("Click again to delete", disarms after 4 s / blur / Esc), a second click or a double-click deletes; the toast (8 s) has an Undo that adds the name back | `types-manager-dialog.tsx` (`arm`, `confirmDelete`, `undoDelete`); the toast is `pointer-events: auto` because an open modal dialog turns toasts off |
> | the Month day popup is structured: chips in the header, section cards with hints, a type icon and a WHEN chip on every row, task state in words (no double ✓) | `components/calendar/day-agenda.tsx`, `day-details-dialog.tsx`; `lib/calendar/day-agenda.ts` (all-day items grouped by type) |
>
> Every submit inside the manager dialog stops at the dialog: it is rendered next to the add form, not in it, because a submit inside a
> portal bubbles through React to the form it was opened from.

---

# Calendar update: the "Type" field becomes a list (super admin only)

> Toolbox + pizzasys rules. Available on `testing` once merged; we will tell you.

## TL;DR

1. **Breaking:** the **"Type (optional)"** field is no longer free text.
   - Pick it from **`GET /api/v1/calendar/types`** and send **`calendar_type_id`**.
   - Sending `category` now returns **422**.
2. **The super admin manages the list:** add, rename and delete. Everyone else may only read it.
3. **Showing a type is unchanged:** events and the feed still carry `category` (the name).

---

## 1. The list: `GET /api/v1/calendar/types` (everyone)

```json
{ "data": [ { "id": 1, "name": "Delivery" }, { "id": 2, "name": "Inspection" } ] }
```
- Sorted by name. Deleted types are not in it.
- Load it when "Add to the calendar" opens, and fill the **Type** dropdown. Keep a "none" option: the type is optional.

## 2. Creating an event or task with a type

```json
POST /api/v1/calendar/events   (or /api/v1/calendar/tasks)
{ "type": "event", "title": "Health inspection", "stores": ["03795-00001"], "date": "2026-12-03",
  "calendar_type_id": 2 }
```
| Send | Result |
|---|---|
| `calendar_type_id` from the list | OK |
| no `calendar_type_id` | OK: no type |
| a deleted or unknown id | **422** `errors.calendar_type_id` |
| **`category`** (free text, as before) | **422** `errors.category`. **Remove it from the form** |

Reminders take no type.

## 3. Reading a type (unchanged, plus one field)

**Event response** (`POST`, `GET /calendar/events/{id}`, actions):
```json
"category": "Inspection",
"calendar_type": { "id": 2, "name": "Inspection", "deleted": false }
```
- No type: both are `null`.
- An event made before this change: `category` = its old free text, and `calendar_type` = `null`.
- `deleted: true` means the type was removed from the list but this event keeps its name. You may show it greyed out.

**Feed:** `extra.category` = the type's name, as before. New: `extra.calendar_type_id`, for filtering by type.

## 4. Managing the list (super admin only)

| Request | Answer |
|---|---|
| `POST /api/v1/calendar/types` `{ "name": "Inspection" }` | **201** `{ data: { id, name } }` |
| `POST /api/v1/calendar/types/{id}` `{ "name": "Health inspection" }` | **200** `{ data: { id, name } }` |
| `DELETE /api/v1/calendar/types/{id}` | **204** |

- **Name:** 1–40 characters, trimmed, unique ignoring case. A duplicate returns **422** `errors.name`.
- **Rename:** every event using the type shows the new name.
- **Delete:** the type leaves the list and can no longer be picked. Events that used it keep showing its name.
- **Adding a deleted name brings it back** (same id).
- An unknown or deleted id on rename or delete → **404**.
- **Who:** pizzasys permission `administer calendar types`, held by **no role**, so only **super-admin**. Everyone else gets **403** from pizzasys.
- **In the UI:** show the "Types" admin screen (or the add/edit/delete buttons) only when `canAccessRoute('POST', '/v1/calendar/types')` allows it.

## 5. Checklist

- [ ] The Type field is a dropdown from `GET /api/v1/calendar/types`, with a "none" option.
- [ ] Create sends `calendar_type_id`, and **never `category`**.
- [ ] Events and the feed still show `category` as the type's name.
- [ ] A "Types" admin screen (list / add / rename / delete), visible to the super admin only.
- [ ] 422 on add or rename shows `errors.name`.
