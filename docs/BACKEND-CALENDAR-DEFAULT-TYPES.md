# Calendar types: the twelve standard types must exist by default (Toolbox request)

> **From the dashboard (frontend) to Toolbox.** Written 2026-12-01, follow-up to `FRONTEND_UPDATE_2026-11-30`
> (the Type list, `docs/CALENDAR-TYPES.md`). This is a request for a backend change; the frontend part is already built.

## Why

The calendar already has twelve types (the chips above the grid and the Filter list): Maintenance, Staff, Cleaning, Dough,
Data entry, Inventory, Tasks, My reminders, Sales, Birthdays, Team, Company.

With the 2026-11-30 change the **Type** dropdown in "Add to the calendar" only shows what `GET /calendar/types` returns, and on a
fresh server that list is **empty**. The product owner wants the opposite:

1. The dropdown **always has the twelve standard types**, with nobody having to create them.
2. A super admin's new types are **added after them** in the same list.
3. A super admin can **rename and delete only their own types**, never the standard ones.

The dashboard cannot do this alone: an event stores its type as `calendar_type_id` (a row in your table), and a
standard type with no row has no id to send. So the standard types have to be rows on your side.

## What we ask for

### 1. Seed the twelve rows (a migration/seeder, safe to run on every deploy)

The `name` must be **exactly** this (the feed sends the name back as `extra.category`, and the dashboard files the event under the
matching chip by that name):

| `name` | Chip it files under in the calendar |
|---|---|
| `Maintenance` | Maintenance |
| `Staff` | Staff (shifts) |
| `Cleaning` | Cleaning |
| `Dough` | Dough |
| `Data entry` | Data entry |
| `Inventory` | Inventory |
| `Tasks` | Tasks |
| `My reminders` | My reminders |
| `Sales` | Sales |
| `Birthdays` | Birthdays |
| `Team` | Team |
| `Company` | Company |

- **"Data entry" is hidden in the dashboard for now** (2026-12-01): it is not offered in the Type list and its events are not shown.
  Please still seed the row (so nothing has to change when it comes back); the dashboard just does not list it yet.
- **Do not seed "Other".** It is not a type: it is where the dashboard puts events whose type is a name it does not know
  (a super admin's own types).
- "Tasks" and "My reminders" are here because the calendar has those chips. An *event* typed "Tasks" files under the Tasks chip.
  A real task or reminder is not affected.
- **Idempotent, matching by name ignoring case and spaces** (the same key you already use for uniqueness):
  - no row with that name → create it with `is_default = true`;
  - a row exists (for example a super admin already made "Cleaning" by hand, or the dashboard's temporary "Add the standard types"
    button did) → **keep its id, normalise the name to the spelling above, set `is_default = true`**; never insert a second one;
  - the row was **deleted** earlier → bring it back (same id, like "adding a deleted name brings it back") with `is_default = true`.

### 2. Mark them: `is_default`

Add a boolean `is_default` (default `false`) to the type, and return it everywhere a type is returned:

```json
GET /api/v1/calendar/types
{ "data": [
  { "id": 1,  "name": "Maintenance", "is_default": true },
  { "id": 2,  "name": "Staff",       "is_default": true },
  "... the other ten standard types, in the order of the table above ...",
  { "id": 13, "name": "Inspection",  "is_default": false }
] }
```

- Order: the standard types first in the order above, then the super admin's own by name. (The dashboard sorts them itself, so this is a
  nicety, not a requirement.)
- `POST /calendar/types` (create) answers `{ data: { id, name, is_default: false } }`. `POST /calendar/types/{id}` (rename) answers the
  same shape.
- Nice to have: the event response's `calendar_type` object (`{ id, name, deleted }`) also carries `is_default`.

### 3. Protect them

| Request | Answer when `{id}` is a standard type |
|---|---|
| `POST /api/v1/calendar/types/{id}` (rename) | **422** `{ "message": "Standard types can't be renamed.", "errors": { "name": ["Standard types can't be renamed."] } }` |
| `DELETE /api/v1/calendar/types/{id}` | **422** `{ "message": "Standard types can't be deleted.", "errors": { "name": ["Standard types can't be deleted."] } }` |

- **Please use 422, not 403.** A 403 is read by the dashboard as "you are not a super admin" and shows that message, which would be wrong here.
- Custom types keep today's behaviour (rename 200, delete 204, 404 for an unknown or deleted id).

### 4. Names stay unique, including the standard ones

A super admin adding `cleaning`, ` DATA   entry ` or renaming their own type to `Company` already gets **422 `errors.name`** from the
existing "unique ignoring case" rule, as long as the standard rows exist. Nothing new, just confirm the rule covers the standard rows.

### 5. Nothing else changes

- Creating an event or task with a standard type: `calendar_type_id` of its row, exactly like any other type. No `category` (still 422).
- Feed: `extra.category` = the type's name, `extra.calendar_type_id` as before.
- Reminders take no type.
- Permissions are unchanged: reading the list is for everyone; add / rename / delete need `administer calendar types` (super admin only).
  The pizzasys rules for `/v1/calendar/types` from the 2026-11-30 note are still to be seeded; this request does not replace that.

## What the dashboard does meanwhile (so nothing breaks before this ships)

- The dropdown and the "Event types" manager always show the twelve standard types first. A row on the server whose **name** is a standard
  name is treated as that standard type even without `is_default`, so shipping the flag later changes nothing visible.
- A standard type the server does not hold yet is shown **greyed out (not pickable)** in the dropdown; the super admin's manager shows a
  button "Add the standard types" that creates the missing ones with `POST /calendar/types` using the exact names above. Once this
  request is live and all twelve exist, that button disappears on its own.
- Rename and delete are never offered for a standard type; the dashboard shows them locked.

## Checklist for the backend

- [ ] Seeder/migration creates (or adopts, or restores) the twelve rows above with `is_default = true`; running it twice changes nothing.
- [ ] `GET /calendar/types` returns them with `is_default`; create and rename answers carry `is_default` too.
- [ ] Rename and delete of a standard type → **422** with the message above (custom types unchanged).
- [ ] Creating or renaming to a standard name (any case or spacing) → 422 `errors.name`.
- [ ] A test: seed twice → still twelve; adopt a hand-made "Cleaning" → same id, now default; restore a deleted "Sales".
