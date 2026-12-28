# Store and manager KPI

_Last updated: 2026-12-27_

Two pages on the Data API (`DATA_API_URL`):

| Page | Route | For |
|---|---|---|
| Store KPI | `/dashboard/store-kpi` | One store: the period's KPI, each week's score line by line, disputes |
| KPI management | `/dashboard/kpi-management` | The KPI Specialist: Managers, Stores, Disputes, Flex days, Setup, Payments |

People are paid on these numbers. The backend does every calculation; the pages only show them.
What the backend confirmed about them is in [KPI-QUESTIONS.md](KPI-QUESTIONS.md).

## 1. Where things are

```
components/kpi/{store,management,shared,guide}
  → lib/hooks/use-kpi*.ts
  → lib/api/services/kpi.service.ts
  → app/api/data/{kpi,score-disputes,stores/[storeId]/…}   (all through _lib/kpi-proxy.ts)
  → DATA_API_URL
```

- `lib/kpi/**` is pure logic with tests (`npm test`): reading answers (`normalize.ts`), fiscal periods
  (`periods.ts`), what can be disputed (`disputes.ts`), managers and "changed since paid" (`managers.ts`),
  how sure a week's labor is (`labor.ts`).
- Types are in `types/kpi.types.ts`, texts in the `kpi` namespace of `en.json` and `ar.json`.

**Environment:** `DATA_API_URL`, the same variable the other Data pages use. Testing is
`https://datatesting.lcportal.cloud/api`, production `https://data.lcportal.cloud/api`. The caller's own
token is always forwarded, never a shared one. Without the variable the proxy falls back to production, like the
other Data routes: check `.env.local` before testing.

## 2. Who sees what

| Who | Sees |
|---|---|
| Anyone who can see the store's reports | Store KPI for that store |
| Store Manager | The same, plus Dispute on their own store |
| KPI Specialist (`manage kpi`, held globally) | KPI management |
| Super admin | Everything |

Both pages sit in their own expandable **KPI** menu in the sidebar, after Data Management, and in the same group in
the phone's bottom-bar editor (`lib/nav/bottom-nav-items.ts`). Somebody who may open neither page doesn't see the menu.

The rules are in `lib/kpi/access.ts` and `lib/hooks/use-kpi-access.ts`. The server decides: a 403 shows its own state.

`getStoreRoles()` is keyed by the store NUMBER (`03795-00001`), rules and permissions by the numeric id.

## 3. Rules that can't be guessed from the code

- **`null` is "nothing yet", never 0.** It is drawn as "—". A broken answer is an error, not an empty list:
  "nothing saved" must never be shown because a field was missing.
- `non_negotiable.downtime` and `other` are COUNTS. `penalty` is the points. It is off the whole week, not one line.
- `score` is before disputes and `final_score` after. Both are shown when they differ.
- **Labor has three states** (`laborOf`): final, not in yet (`has_final_labor: false`), and an estimate
  (`final_labor_unavailable: true`, at the top of the answer and on each week). The last one means Hiring didn't answer:
  - every screen that shows points says "These scores are estimates" above them (`EstimateNotice`);
  - Payments can't save, because `POST payments` answers 503 then, and nobody is called "changed since paid",
    because nearly everybody would be.
- A week with a dispute carries a bubble on its button (`DisputeMark`). It shows one status: waiting before approved
  before rejected (`weekDisputeStatus`).
- A dispute carries its own `label`, `lost` and `max`. `lost` is what the line misses NOW, before any dispute. All three
  are `null` when the week no longer has that line, and absent until the Data service is updated: then they are read
  from the week if it is already loaded, else no points are shown. Never load a period for them (`factsFor`).
- **A saved "who ran this store" list is final.** The backend fills a week in every day at 17:30 New York time, once
  Screens is ready, which can be days after the week ended, and skips every store that already has a list. So a name left
  out is never added and that person loses their KPI. Therefore:
  - the dialog says "this is the full list" on EVERY day, never only on some: don't tie it to a date again;
  - an empty list means "nobody ran it" and is confirmed first;
  - `fillOf()` only decides whether to also suggest waiting (the week isn't over, or it ended last). It shows even when a
    name is there, because the Store Manager can be listed before the others are. The API has no "filled" flag yet.
- Weeks start on Tuesday and are plain dates (`YYYY-MM-DD`): never `new Date(string)`.
- `PUT weeks`, `doublers` and `managers` REPLACE the whole list, so the page always sends the full one. To never
  drop somebody by accident (`lib/kpi/setup.ts`, `useSaveSetting`):
  - an edit is kept as "added" and "removed" and applied to a list no older than two minutes;
  - the saved list from the answer is put on screen at once (`PeriodKpiResponse.saved`), so a reload that fails
    can't bring the old one back;
  - a dialog that was cancelled never opens again with its old edit.
- A saved payment version can't be deleted: it is confirmed first, with warnings for a running period,
  waiting disputes and labor that isn't final. When no answer comes back (`KpiError.mayHaveLanded`), the versions
  are looked at before Save opens again. Who changed is decided by `changesSince()`: the API's `difference` first,
  the two KPIs when it sent none, and people who were paid but are no longer listed count too.
- A dispute that was stopped or timed out after its upload is looked for before it is called failed.
- The open dispute is pinned: a newer one arriving on top must not take its place under a half-written note.
- Unfinished edits and notes are kept while another tab is open (`drafts` in the management context).
- A week that isn't over is "running" only once it has begun (`hasBegun`).
- Never write a line's name or maximum by hand: use `label` and `max` from the API.
- Errors show the server's own sentence. 422 goes next to its field, 503 keeps "Try again", 429 says how long to wait.

## 4. Requests: ask as little as possible

The two KPI reads allow about 20 loads a minute per user, and a period's first load is slow.

- The Refresh button can be pressed once every few seconds at most (`refresh-button.tsx`), and a tab with a list of its own
  hands it over with `useRefreshableList`.
- No timers, no refresh on focus, no retries in the proxy.
- An answer that was asked for before a save and arrives after it is not remembered (`writesSoFar`).
- Every answer is kept for two minutes (people: ten), so going back to a tab or period asks nothing
  (`lib/kpi/cache.ts`). A write drops only what it can have moved.
- One period load serves Managers, Stores, Flex, Setup and Payments.
- A dispute from an older period asks for nothing more: it brings its own line name and points.
- The first page of waiting disputes serves both the tab's badge and its list.
- **A decision costs one request.** The lists are corrected on screen, more disputes are asked for only when
  the page runs low, and the period loads again once, when a tab that shows numbers opens (`numbersMoved`).
- Stepping quickly through periods asks only for the one it stops on.

What each screen asks for:

| Action | Requests |
|---|---|
| Open Store KPI | 1 |
| Switch weeks | 0 |
| Send a dispute | 1 save + 1 reload |
| Open KPI management | 2 (the period, the waiting disputes) |
| Open Stores, Disputes or Setup | 0 (Setup: 1 the first time, for the people list) |
| Open Flex days | 1, plus the people list the first time |
| Open Payments | 1 |
| Refresh | 1 on Store KPI. On management only what the open tab shows: 1, or 2 on Flex days and Payments, plus the waiting disputes when their count is over a minute old |
| Decide a dispute | 1 |
| Save in Setup, add or remove a flex day | 1 save + 1 reload (Setup's lists: 1 more before it when the page is older than 2 minutes) |
| Save a payment version | 1 save + 2 reloads (1 more when the dialog opens on numbers older than a minute) |
| Next page of waiting disputes | 1, plus 1 after deciding some, so none is skipped |

## 5. Design

- Reference: the KPI design canvas. Calm neutral surfaces, white cards on a grey page. Colour only means something:
  green is good or given back, red is lost, amber is a warning.
- Everything lays itself out by the room it has (`@container/kpi`), not by the window, because the sidebar takes a
  third of a tablet. Tables become cards when their columns no longer fit. When you change a table's columns, check
  the width at which it switches: the sum of the minimum widths, the gaps and the padding must fit.
- Pickers are `KpiSelect` and `KpiMultiSelect` (search, check boxes, fixed height).
- Numbers go through `lib/kpi/format.ts`: the invisible mark before a sign keeps "−10.5" readable in Arabic.
- People's own words use `dir="auto"`.

## 6. The page guide

Both pages have a page guide button, the same bare icon as on the dashboards and Screens (`components/kpi/guide/`). **Whenever a page changes, change its guide in the same
commit:** give a new part a `data-guide-id` and a step in `store-kpi-guide.ts` or `management-guide.ts`, with its text
in `kpi.guide` in both languages. A management step names its `tab`, and the tour opens it.
