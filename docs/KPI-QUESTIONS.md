# KPI: questions for the backend

_Last updated: 2026-12-27_

**All 12 are answered (2026-12-24).** The short answers:

| # | Answer |
|---|---|
| 1 | Fixed in the Data code. When Hiring is down the KPI answers 200 with an estimated labor and `final_labor_unavailable: true`, at the top and on each week. Only `POST payments` still answers 503 then |
| 2 | Yes: every Doubler, and everybody of a running or future week, is always in `managers`. Saving who ran a store fixes that store and week, whatever the day: nobody is ever added to it automatically (2026-12-27) |
| 3 | File links are public and never expire. A missing file answers 403 |
| 4 | `dispute store score` (per store) and `manage kpi` (global), with the new global role `KPI Specialist`. The seeders must be run on testing. Not on production yet |
| 5 | A day is left out when nobody covered it or it is already recorded as a flex day |
| 6 | No: a dispute is always in its week's `disputes` |
| 7 | Yes: every dispute now has `label`, `lost` and `max`. All three are `null` when the week no longer has the line |
| 8 | No: one dispute per line and week. The KPI Specialist changes the decision instead |
| 9 | No: managers don't see their own KPI |
| 10 | Yes, paying early is allowed. Keep the warning |
| 11 | labor 30, overtime_hours 10, portal 10, hnr_plus 20, transfer_in 7.5, items_turned_off 7.5, orders_vs_sales 15. Older weeks can have normal_hours and hnr |
| 12 | Yes: the next period answers 200, with its managers |

**Waiting on the backend:** 1 and 7 on testing, the seeders of 4 on testing and then production.

**Added 2026-12-27:** the KPI and Business Reports always show the same score, because both use Hiring's final labor.
Still being asked to the manager: whether the permission rules of 4 are live (the KPI routes check nothing themselves),
whether "LC Audit" and "Senior" are needed (build nothing for them), and whether the backend should also refuse a
period without weeks and an unchanged payment, as our page does. A `managers_filled` flag per week may come later.

The questions as they were sent:

---

Hi! The two KPI pages in the dashboard are built: **Store KPI** and **KPI management**. While building them from
the "Store and manager KPI: frontend guide", we found 12 things the guide doesn't say clearly.

**How to use this file**

- Each question shows the endpoint, an example of the answer, and what we need to know.
- Write your answer on the **Answer** line. A "yes" or "no" is often enough.
- Nothing is blocked. Until you answer, the page uses the choice under "What the page does now".
- **Please start with questions 1 to 4.** They can show wrong things or lose data. The rest can wait.

**About the examples:** names and numbers are made up. "From the guide" means copied from your guide (sometimes
shortened). "Example" means we wrote it to explain the question. All paths are on the Data API
(`DATA_API_URL`, testing: `https://datatesting.lcportal.cloud/api`).

| # | Question in one line | Why it matters |
|---|---|---|
| 1 | Why does the KPI answer 503 on testing? | The page can't show a score |
| 2 | Is everybody always inside `managers`? | Saving could remove a person |
| 3 | Do dispute photos open without a token? | Photos could look broken |
| 4 | Are the KPI rules in pizzasys, and which permissions do they use? | People could miss the menu or the Dispute button |
| 5 | Why `days_off: 3` but only 2 days listed? | Confusing for the user |
| 6 | Can `returned` have points when `disputes` is empty? | Dispute button could show wrongly |
| 7 | Can a dispute carry its points and its line name? | Saves one slow request |
| 8 | Can a rejected dispute be sent again? | We block it today |
| 9 | Should managers see their own KPI? | No endpoint for it |
| 10 | Can a period be paid before it is over? | We allow it, with a warning |
| 11 | What are all the score lines? | Only to check with real data |
| 12 | Can we load the next period? | To prepare it early |

---

# Please answer first

## 1. Why does the KPI answer 503 on testing?

**In simple words:** we ask the Data service for a store's score. The Data service asks Hiring for the final labor.
Hiring doesn't give it, so we get no score at all.

**Endpoint**

```
GET /stores/03795-00001/kpi/2026/12
```

**What the Data service answers (real, from testing, 2026-12-23):** status `503`, with this message

```
Final labor could not be read from Hiring. Try again in a moment.
```

**What we need to know**

1. Is the Hiring address set on the testing Data service, and does it point to testing Hiring?
2. Is the token it uses for Hiring still valid, and may it read final labor?
3. Is Hiring's labor endpoint live on testing, or is it too slow and timing out?

**What the page does now:** it shows your message with a "Try again" button. It never shows 0.

**Answer:**

---

## 2. Is everybody always inside `managers`?

**In simple words:** think of a class list. To add one child, we must send you the *whole* list again. If one child
was missing from the list you gave us, we send it back without them, and they are gone. Nobody notices.

### 2a. Doublers

**Step 1: we read who the Doublers are.** The guide says to take everyone with `position: "Doubler"`.

```
GET /kpi/2026/11
```

Example (shortened):

```json
{
  "managers": [
    { "user_id": 1, "name": "Ana", "position": "Store Manager" },
    { "user_id": 2, "name": "Ben", "position": "Doubler" }
  ]
}
```

**Step 2: we save the whole list again.** Here somebody adds Cara (3):

```
PUT /kpi/2026/11/doublers
```

```json
{ "user_ids": [2, 3] }
```

**The problem:** say Dan (5) is a Doubler too, but he ran **no store** this period. Is Dan inside `managers`?

- If **yes**, all is good.
- If **no**, we never see Dan. We save `[2, 3]`, and Dan is no longer a Doubler.

**What we need to know:** does a Doubler who ran no store still come back in `managers`?

**The best fix, if not:** send the list by itself, for example:

```json
{ "doublers": [2, 5], "managers": [] }
```

### 2b. Who ran a store

**In simple words:** the same problem, for the people who ran a store in one week.

We read them from `managers[].weeks[].stores[]` in the same answer (from the guide):

```json
{
  "user_id": 1,
  "name": "Ana",
  "weeks": [
    {
      "week_start": "2026-10-13",
      "score": 70,
      "stores": [{ "store": "03795-00001", "final_score": 70 }]
    }
  ]
}
```

And we save the whole list with:

```
PUT /kpi/weeks/2026-10-13/stores/03795-00001/managers
```

```json
{ "user_ids": [1, 3] }
```

**What we need to know:** for a week that is **still running**, or a period that **hasn't started**, are these people
already in the answer, even though there is no score yet? If not, our page says "Nobody", and a correction would
replace a list we never saw.

**What the page does now:** it trusts that `managers` is complete, for both.

**Answer 2a:**

**Answer 2b:**

---

## 3. Do dispute photos open without a token?

**In simple words:** you send us a link to a photo. Is the door open, or does it need a key? A picture on a web page
can't carry the key (the Bearer token).

**Endpoint:** every answer that has a dispute, for example

```
GET /score-disputes?pending=1&page=1&per_page=20
```

From the guide (shortened):

```json
{
  "id": 1,
  "files": [
    { "id": 4, "name": "oven.png", "mime_type": "image/png", "url": "https://..." }
  ]
}
```

**What we need to know**

1. Does `url` open in a browser with **no** `Authorization` header?
2. If it is a signed link, how long does it work? We keep an answer for two minutes, and a page can stay open longer.

**What the page does now:** it opens `url` as it is. If it needs a token, every photo looks broken, and we have to
load the files through our own server instead.

**Answer:**

---

## 4. Are the KPI rules in pizzasys, and which permissions do they use?

**In simple words:** pizzasys has a list that says who may open which door. The dashboard reads that list to decide
what to show. A door that isn't on the list is treated as closed, so we hide it.

**Where we read the list**

```
GET /auth/general-overview      (pizzasys)
```

**The rules we look for** (service name `Data`):

| What the user sees | Method and path we look for | Who we expect |
|---|---|---|
| "Store KPI" in the menu | `GET /stores/{store}/kpi/{year}/{period}` | Anyone who sees the store's reports, checked **for that store** |
| The Dispute button | `POST /stores/{store}/score-disputes` | The Store Manager, checked **for that store** |
| "KPI management" in the menu, and the page | `GET /kpi/{year}/{period}` | `manage kpi`, held **globally** |

The other 12 endpoints need rules too, because your server checks them. The page doesn't look at those rules itself.

**What we need to know**

1. Do rules exist for all 15 KPI endpoints? On testing? On production?
2. What is the **exact** permission name for the dispute rule?
3. Is `manage kpi` written exactly like this, with a space and small letters?
4. Which role has `manage kpi`? Does it already exist?

**What the page does now, while a rule is missing**

- **Store KPI:** shown to people who can already open the store's daily report.
- **Dispute button:** shown to the Store Manager of that store.
- **KPI management:** somebody with `manage kpi` can open the page by its address, but doesn't see it in the menu.
  Super admins see everything.

Your server always has the last word: if it answers `403`, the page says "no access".

**Answer:**

---

# These can wait

## 5. Why `days_off: 3` but only 2 days listed?

**In simple words:** the answer says "Ana was away 3 days", but then names only 2 of them. Where is the third?

```
GET /kpi/2026/11/flex-suggestions
```

From the guide (shortened):

```json
{
  "name": "Ana",
  "days_off": 3,
  "extra_days": 1,
  "days": [
    { "date": "2026-10-15", "covered_by": [{ "user_id": 2, "name": "Ben" }] },
    { "date": "2026-10-16", "covered_by": [{ "user_id": 2, "name": "Ben" }] }
  ]
}
```

**What we need to know:** is a day left out on purpose when nobody covered it? Or is it only a short example?

**What the page does now:** it writes "3 days" and lists the 2 days you sent.

**Answer:**

---

## 6. Can `returned` have points when `disputes` is empty?

**In simple words:** 10 points were given back, but we can't see who asked for them.

```
GET /stores/03795-00001/kpi/2026/11
```

From the guide (shortened):

```json
{
  "week_start": "2026-10-13",
  "lines": [
    { "key": "labor", "label": "Labor", "score": 10, "max": 30, "lost": 20, "returned": 10 }
  ],
  "disputes": []
}
```

Points are only given back by an approved dispute, so we expected one inside `disputes`.

**What we need to know:** is an approved dispute **always** in that week's `disputes`?

**Why it matters:** we show the Dispute button when a line isn't in `disputes`. If an approved one is missing, the
manager sees the button again and gets an error after pressing Send.

**What the page does now:** it always shows `returned`, and hides the button only for lines inside `disputes`.

**Answer:**

---

## 7. Can a dispute carry its points and its line name?

**In simple words:** the person deciding wants to read "Labor, lost 20 of 30 points". The dispute only says `labor`,
so we have to look up the rest somewhere else.

```
GET /score-disputes?page=1&per_page=20
```

Today, from the guide (shortened):

```json
{ "id": 1, "store": "03795-00001", "week_start": "2026-10-13", "line": "labor" }
```

What would help us (3 new fields):

```json
{
  "id": 1,
  "store": "03795-00001",
  "week_start": "2026-10-13",
  "line": "labor",
  "label": "Labor",
  "lost": 20,
  "max": 30
}
```

**What we need to know:** can you add `label`, `lost` and `max`?

**What the page does now:** it finds them in `GET /kpi/{year}/{period}`. For a dispute from an older period, that
loads the whole older period, which is slow and counts toward the 20 loads a minute.

**Answer:**

---

## 8. Can a rejected dispute be sent again?

**In simple words:** the manager asked, and the answer was "no". May they ask again with better proof?

```
POST /stores/03795-00001/score-disputes
```

From the guide, the answer when the line was already disputed (status `422`):

```json
{
  "message": "This line is already disputed for that week.",
  "errors": { "line": ["This line is already disputed for that week."] }
}
```

**What we need to know:** does this also happen when the first dispute was **rejected**?

**What the page does now:** one dispute per line and week, whatever the answer was. The KPI Specialist can still
change a decision later.

**Answer:**

---

## 9. Should managers see their own KPI?

**In simple words:** managers are paid on `base + flex + bonus`, but no page shows it to them. They only see their
store's score.

The numbers are only here, and only the KPI Specialist may open it:

```
GET /kpi/2026/11
```

```json
{ "name": "Ana", "base": 70, "flex": -10.5, "bonus": 0, "kpi": 59.5 }
```

**What we need to know:** is that on purpose? If managers should see their own, we need a new endpoint that returns
only the signed-in person.

**What the page does now:** it shows it to nobody but the KPI Specialist and super admins.

**Answer:**

---

## 10. Can a period be paid before it is over?

**In simple words:** saving a payment is like taking a photo of everyone's score. May we take it before the game ends?
A photo can't be thrown away.

```
POST /kpi/2026/11/payments      (no body)
```

From the guide, status `201`:

```json
{ "version": 1 }
```

**What we need to know:** should the server refuse this while a week is still running, a dispute is still waiting, or
labor isn't final?

**What the page does now:** it allows it, but shows a clear warning first that names exactly those three things.

**Answer:**

---

## 11. What are all the score lines?

**In simple words:** the guide says there are 7 lines but shows only 2. We want to see the other 5 names once.

```
GET /stores/03795-00001/kpi/2026/11
```

From the guide (shortened):

```json
{
  "lines": [
    { "key": "labor", "label": "Labor", "max": 30 },
    { "key": "portal", "label": "Portal", "max": 10 }
  ]
}
```

**What we need to know:** the `key`, `label` and `max` of all 7 lines, and of older weeks that had different ones.

**What the page does now:** it writes no line name by hand. It shows whatever you send, so a new line appears by
itself. This is only to check the page once with real data.

**Answer:**

---

## 12. Can we load the next period?

**In simple words:** the KPI Specialist wants to prepare the next period (its weeks and its Doublers) before it starts.

If today is in period 11:

```
GET /kpi/2026/12
```

Example of what we hope for: the weeks are listed, and there are no scores yet.

```json
{
  "year": 2026,
  "period": 12,
  "weeks": [
    { "week_start": "2026-11-03", "week_end": "2026-11-09", "is_over": false }
  ],
  "store_of_month": null,
  "stores": [],
  "managers": []
}
```

**What we need to know**

1. Does it answer like this, or with `404`?
2. If `managers` is empty here, how do we see the Doublers that were already chosen for it? (The same problem as 2a.)

**What the page does now:** the Specialist can open one period ahead. If the server refuses, the page shows your message.

**Answer:**

---

Thank you! When an answer changes something, we update the pages. How they work today is in `docs/KPI.md`.
