/**
 * The KPI's pure rules: reading the API's answers, fiscal periods and plain dates,
 * what can be disputed, who changed since they were paid. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clearKpiCache, readCache, writeCache, writesSoFar } from "./cache";
import {
  canDisputeLine,
  canDisputePenalty,
  categoryMax,
  clampPercent,
  factsFor,
  needsMoreDisputes,
  readPercent,
  readableKey,
  weekDisputeStatus,
  withDispute,
  withoutDispute,
} from "./disputes";
import { KpiError, kpiErrorFromHttp } from "./errors";
import { kindOf, problemWith, safeFileUrl } from "./files";
import { points, share, shortDay, signedPoints } from "./format";
import { laborOf } from "./labor";
import { changedSincePaid, changesSince, paidSummary, recordedFlexDays, ranKey, sortManagers, whoRan } from "./managers";
import { savedIds, savedWeeks, toDisputePage, toNumber, toPayments, toPeriodKpiResponse, toStoreKpiResponse, toSuggestions } from "./normalize";
import {
  addableWeeks,
  comparePeriods,
  currentPeriod,
  hasBegun,
  listPeriods,
  parseDay,
  parsePeriod,
  periodBounds,
  shownRange,
  stepPeriod,
  usualRange,
  usualWeeks,
} from "./periods";
import { doublerIds, editOf, fillOf, ranList, sameMembers, withDoublers, withEdit, withRan, withWeeks } from "./setup";

/* The examples of the backend's guide, as they were sent. */
const STORE_ANSWER = {
  year: 2026,
  period: 11,
  weeks: [{ week_start: "2026-10-13", week_end: "2026-10-19", is_over: true }],
  is_store_of_month: false,
  store: {
    store: "03795-00001",
    kpi: 63,
    weeks: [
      {
        week_start: "2026-10-13",
        score: 53,
        final_score: 63,
        has_final_labor: true,
        lines: [
          { key: "labor", label: "Labor", score: 10, max: 30, actual_percent: 24.7, lost: 20, returned: 10 },
          { key: "portal", label: "Portal", score: 8, max: 10, lost: 2, returned: 0 },
        ],
        non_negotiable: { downtime: 1, other: 0, penalty: 25, returned: 0 },
        disputes: [],
      },
    ],
  },
};

const MANAGER = {
  user_id: 1,
  name: "Ana",
  position: "Store Manager",
  base: 70,
  flex: -10.5,
  bonus: 0,
  kpi: 59.5,
  paid: { version: 1, base: 70, flex: 0, bonus: 0, kpi: 70, saved_at: "2026-11-05T15:00:00.000000Z", difference: -10.5 },
  weeks: [{ week_start: "2026-10-13", score: 70, stores: [{ store: "03795-00001", final_score: 70 }] }],
  days_off: [{ id: 7, date: "2026-10-15", user_id: 2, name: "Ben", points: -10.5 }],
  days_covered: [],
};

const PERIOD_ANSWER = {
  year: 2026,
  period: 11,
  weeks: STORE_ANSWER.weeks,
  store_of_month: "03795-00002",
  stores: [],
  managers: [
    MANAGER,
    {
      user_id: 2,
      name: "Ben",
      position: "Doubler",
      base: 83,
      flex: 10.5,
      bonus: 25,
      kpi: 118.5,
      paid: null,
      weeks: [],
      days_off: [],
      days_covered: [{ id: 7, date: "2026-10-15", user_id: 1, name: "Ana", points: 10.5 }],
    },
  ],
};

const DISPUTE = {
  id: 1,
  store: "03795-00001",
  week_start: "2026-10-13",
  line: "labor",
  category: "pne_maintenance",
  reason: "The oven was down",
  status: "approved",
  approved_percent: 50,
  decision_note: "Confirmed with maintenance",
  submitted_by: "Dana Whitfield",
  submitted_at: "2026-10-21T14:05:00+00:00",
  decided_by: "Sam Lee",
  decided_at: "2026-10-22T09:30:00+00:00",
  files: [{ id: 4, name: "oven.png", mime_type: "image/png", url: "https://x.test/oven.png" }],
};

describe("reading the answers", () => {
  it("keeps every field of a store's KPI", () => {
    const kpi = toStoreKpiResponse(STORE_ANSWER);
    const [week] = kpi.store.weeks;
    assert.equal(kpi.store.kpi, 63);
    assert.equal(week.score, 53);
    assert.equal(week.final_score, 63);
    assert.deepEqual(week.lines[0], { key: "labor", label: "Labor", score: 10, max: 30, actual_percent: 24.7, lost: 20, returned: 10 });
    assert.equal(week.lines[1].actual_percent, null);
    assert.deepEqual(week.non_negotiable, { downtime: 1, other: 0, penalty: 25, returned: 0 });
  });

  it("calls a broken answer an error, never an empty list", () => {
    for (const broken of [null, "<html></html>", {}, { data: null }, []]) {
      assert.throws(() => toPayments(broken), { code: "SERVER" });
      assert.throws(() => toDisputePage(broken), { code: "SERVER" });
      assert.throws(() => toPeriodKpiResponse(broken), { code: "SERVER" });
      assert.throws(() => toStoreKpiResponse(broken), { code: "SERVER" });
    }
    assert.deepEqual(toPayments({ data: [] }), []);
  });

  it("never turns a missing score into 0", () => {
    const kpi = toStoreKpiResponse({ ...STORE_ANSWER, store: { store: "03795-00001", kpi: null, weeks: [{ week_start: "2026-10-13" }] } });
    assert.equal(kpi.store.kpi, null);
    assert.equal(kpi.store.weeks[0].score, null);
    assert.equal(kpi.store.weeks[0].final_score, null);
    assert.equal(points(kpi.store.kpi), "—");
  });

  it("reads decimals sent as text, and refuses what isn't a number", () => {
    assert.equal(toNumber("59.50"), 59.5);
    assert.equal(toNumber(""), null);
    assert.equal(toNumber("abc"), null);
    assert.equal(toNumber(null), null);
    assert.equal(toNumber(0), 0);
  });

  it("warns about labor only when the API says false", () => {
    const withFlag = (has_final_labor: unknown) =>
      toStoreKpiResponse({ store: { store: "s", weeks: [{ week_start: "2026-10-13", has_final_labor }] } }).store.weeks[0].has_final_labor;
    assert.equal(withFlag(false), false);
    assert.equal(withFlag(true), true);
    assert.equal(withFlag(undefined), true);
  });

  it("calls the scores estimates when Hiring didn't answer, wherever the flag is", () => {
    const [week] = STORE_ANSWER.store.weeks;
    const flagged = { ...STORE_ANSWER.store, weeks: [{ ...week, final_labor_unavailable: true }] };
    assert.equal(toStoreKpiResponse(STORE_ANSWER).final_labor_unavailable, false);
    assert.equal(toStoreKpiResponse({ ...STORE_ANSWER, final_labor_unavailable: true }).final_labor_unavailable, true);
    assert.equal(toStoreKpiResponse({ ...STORE_ANSWER, store: flagged }).final_labor_unavailable, true);
    assert.equal(toPeriodKpiResponse(PERIOD_ANSWER).final_labor_unavailable, false);
    assert.equal(toPeriodKpiResponse({ ...PERIOD_ANSWER, final_labor_unavailable: true }).final_labor_unavailable, true);
    assert.equal(toPeriodKpiResponse({ ...PERIOD_ANSWER, stores: [flagged] }).final_labor_unavailable, true);
  });

  it("tells an estimated labor from one that isn't in yet", () => {
    assert.equal(laborOf({ has_final_labor: true, final_labor_unavailable: false }), "final");
    assert.equal(laborOf({ has_final_labor: false, final_labor_unavailable: false }), "waiting");
    assert.equal(laborOf({ has_final_labor: false, final_labor_unavailable: true }), "estimated");
    assert.equal(laborOf({ has_final_labor: true, final_labor_unavailable: true }), "estimated");
  });

  it("reads a dispute's own line name and points, and their absence", () => {
    const read = (extra: object) => {
      const { label, lost, max } = toDisputePage({ data: [{ ...DISPUTE, ...extra }] }).data[0];
      return { label, lost, max };
    };
    assert.deepEqual(read({ label: "Labor", lost: 20, max: 30 }), { label: "Labor", lost: 20, max: 30 });
    assert.deepEqual(read({ label: null, lost: null, max: null }), { label: null, lost: null, max: null });
    assert.deepEqual(read({}), { label: null, lost: null, max: null });
  });

  it("reads a dispute page, and an empty one", () => {
    const page = toDisputePage({ data: [DISPUTE], current_page: 1, last_page: 3, per_page: 20, total: 41 });
    assert.equal(page.total, 41);
    assert.equal(page.data[0].files[0].name, "oven.png");
    assert.equal(page.data[0].approved_percent, 50);
    assert.deepEqual(toDisputePage({ data: [], current_page: 1, last_page: 1, per_page: 20, total: 0 }).data, []);
  });

  it("reads an answer that really is empty as empty", () => {
    assert.deepEqual(toPeriodKpiResponse({ stores: [], managers: [] }).managers, []);
    assert.deepEqual(toStoreKpiResponse({ store: {} }).store.weeks, []);
    assert.deepEqual(toSuggestions({ data: [] }), []);
    assert.deepEqual(toDisputePage({ data: [], total: 0 }).data, []);
  });

  it("puts the newest payment first", () => {
    const versions = toPayments({ data: [{ version: 1, managers: [] }, { version: 2, managers: [] }] }).map((p) => p.version);
    assert.deepEqual(versions, [2, 1]);
  });
});

describe("periods and plain dates", () => {
  it("knows today's period from the fiscal calendar", () => {
    assert.deepEqual(currentPeriod(new Date(2026, 11, 23)), { year: 2026, period: 13 });
    assert.deepEqual(currentPeriod(new Date(2026, 9, 15)), { year: 2026, period: 11 });
    assert.deepEqual(currentPeriod(new Date(2026, 11, 29)), { year: 2027, period: 1 });
  });

  it("steps over a year end both ways", () => {
    assert.deepEqual(stepPeriod({ year: 2026, period: 13 }, 1), { year: 2027, period: 1 });
    assert.deepEqual(stepPeriod({ year: 2027, period: 1 }, -1), { year: 2026, period: 13 });
    assert.ok(comparePeriods({ year: 2027, period: 1 }, { year: 2026, period: 13 }) > 0);
  });

  it("covers the guide's example weeks", () => {
    assert.deepEqual(usualRange({ year: 2026, period: 11 }), { from: "2026-10-06", to: "2026-11-02" });
    assert.deepEqual(usualWeeks({ year: 2026, period: 11 }), ["2026-10-06", "2026-10-13", "2026-10-20", "2026-10-27"]);
  });

  it("prints the period's real weeks once they are loaded", () => {
    assert.deepEqual(shownRange({ year: 2026, period: 11 }, toStoreKpiResponse(STORE_ANSWER).weeks), { from: "2026-10-13", to: "2026-10-19" });
    assert.deepEqual(shownRange({ year: 2026, period: 11 }, []), { from: "2026-10-06", to: "2026-11-02" });
  });

  it("calls a week running only once it has begun", () => {
    const week = { week_start: "2026-12-22", is_over: false };
    assert.equal(hasBegun(week, "2026-12-22"), true);
    assert.equal(hasBegun(week, "2026-12-21"), false);
    assert.equal(hasBegun({ ...week, is_over: true }, "2026-12-21"), true);
  });

  it("reads a plain date without moving it to another day", () => {
    assert.equal(parseDay("2026-10-13")?.getDate(), 13);
    assert.equal(shortDay("2026-10-13", "en"), "Oct 13");
    assert.equal(parseDay("2026-02-30"), null);
    assert.equal(parseDay("nope"), null);
  });

  it("refuses a period from the URL that doesn't exist or isn't open yet", () => {
    const bounds = periodBounds(0, new Date(2026, 11, 23));
    assert.deepEqual(parsePeriod("2026", "11", bounds), { year: 2026, period: 11 });
    assert.equal(parsePeriod("2026", "14", bounds), null);
    assert.equal(parsePeriod("2027", "1", bounds), null);
    assert.equal(parsePeriod(null, "3", bounds), null);
    assert.deepEqual(listPeriods(bounds)[0], { year: 2026, period: 13 });
    assert.equal(listPeriods(bounds).length, 39);
  });

  it("offers only weeks the period doesn't hold, and says where they come from", () => {
    const ref = { year: 2026, period: 11 };
    const choices = addableWeeks(ref, ["2026-10-06", "2026-10-13", "2026-10-20"]);
    assert.equal(choices.some((c) => c.week_start === "2026-10-13"), false);
    assert.deepEqual(choices.find((c) => c.week_start === "2026-10-27"), { week_start: "2026-10-27", from: null });
    assert.deepEqual(choices.find((c) => c.week_start === "2026-11-03")?.from, { year: 2026, period: 12 });
  });
});

describe("disputes", () => {
  const [week] = toStoreKpiResponse(STORE_ANSWER).store.weeks;
  const disputed = { ...week, disputes: toDisputePage({ data: [DISPUTE, { ...DISPUTE, id: 2, line: "non_negotiable" }] }).data };

  it("offers the button on a line that lost points and has no dispute", () => {
    assert.equal(canDisputeLine(week, week.lines[0]), true);
    assert.equal(canDisputeLine(disputed, week.lines[0]), false);
    assert.equal(canDisputeLine(disputed, week.lines[1]), true);
    assert.equal(canDisputeLine(week, { ...week.lines[0], lost: 0 }), false);
  });

  it("treats the penalty as its own line", () => {
    assert.equal(canDisputePenalty(week), true);
    assert.equal(canDisputePenalty(disputed), false);
    assert.equal(canDisputePenalty({ ...week, non_negotiable: { downtime: 0, other: 0, penalty: 0, returned: 0 } }), false);
  });

  it("finds the points a dispute is about", () => {
    const about = (line: string, own: { label?: string; lost?: number; max?: number } = {}) => ({ line, label: null, lost: null, max: null, ...own });
    // Its own numbers win, and need no week.
    assert.deepEqual(factsFor(about("labor", { label: "Labor", lost: 12, max: 35 }), week), { label: "Labor", lost: 12, max: 35 });
    assert.deepEqual(factsFor(about("non_negotiable", { label: "Non-negotiable", lost: 25 })), { label: "Non-negotiable", lost: 25, max: null });
    assert.deepEqual(factsFor(about("labor", { label: "Labor", lost: 0, max: 35 }), week), { label: "Labor", lost: 0, max: 35 });
    // Without them: the week, when it is loaded.
    assert.deepEqual(factsFor(about("labor"), week), { label: "Labor", lost: 20, max: 30 });
    assert.deepEqual(factsFor(about("non_negotiable"), week), { label: null, lost: 25, max: null });
    assert.equal(factsFor(about("gone"), week), null);
    assert.equal(factsFor(about("labor"), null), null);
    assert.equal(readableKey("food_cost"), "Food cost");
  });

  it("marks a disputed week, and one still waiting before one that was answered", () => {
    const having = (...statuses: string[]) => weekDisputeStatus({ disputes: toDisputePage({ data: statuses.map((status) => ({ ...DISPUTE, status })) }).data });
    assert.equal(having(), null);
    assert.equal(having("rejected"), "rejected");
    assert.equal(having("rejected", "approved"), "approved");
    assert.equal(having("approved", "rejected", "pending"), "pending");
  });

  it("holds a percent inside its category's limit", () => {
    assert.equal(categoryMax("blueline_shortage"), 70);
    assert.equal(categoryMax("pne_maintenance"), 50);
    assert.equal(clampPercent(80, 50), 50);
    assert.equal(clampPercent(-4, 50), 0);
    assert.equal(clampPercent(Number.NaN, 50), 0);
  });

  it("reads a typed decimal as its whole part, not ten times more", () => {
    assert.equal(readPercent("33.5"), 33);
    assert.equal(readPercent("33."), 33);
    assert.equal(readPercent(""), 0);
    assert.equal(readPercent("\u0663\u0663"), 33);
  });
});

describe("managers", () => {
  const period = toPeriodKpiResponse(PERIOD_ANSWER);

  it("counts who changed, and who was never paid, since the last version", () => {
    const summary = paidSummary(period.managers);
    assert.equal(summary.version, 1);
    assert.deepEqual(summary.changed.map((m) => m.name), ["Ana"]);
    assert.deepEqual(summary.added.map((m) => m.name), ["Ben"]);
    assert.equal(changedSincePaid(period.managers[1]), false);
    assert.equal(paidSummary([period.managers[1]]).added.length, 0);
  });

  it("joins the two halves of a flex day into one row", () => {
    const [day, ...rest] = recordedFlexDays(period);
    assert.equal(rest.length, 0);
    assert.deepEqual(day.absent, { user_id: 1, name: "Ana", points: -10.5 });
    assert.deepEqual(day.covering, { user_id: 2, name: "Ben", points: 10.5 });
  });

  it("names the other person even when they have no row", () => {
    const [day] = recordedFlexDays({ managers: [period.managers[0]] });
    assert.deepEqual(day.covering, { user_id: 2, name: "Ben", points: null });
  });

  it("knows who ran a store in a week", () => {
    assert.deepEqual(whoRan(period).get(ranKey("2026-10-13", "03795-00001")), [{ id: 1, name: "Ana" }]);
  });

  it("sorts by KPI with the ones without a number last", () => {
    const none = { ...period.managers[0], user_id: 3, name: "Cy", kpi: null };
    assert.deepEqual(sortManagers([none, ...period.managers], "kpi", true).map((m) => m.name), ["Ben", "Ana", "Cy"]);
    assert.deepEqual(sortManagers([none, ...period.managers], "kpi", false).map((m) => m.name), ["Ana", "Ben", "Cy"]);
  });
});

describe("errors", () => {
  it("keeps the backend's sentence and its fields", () => {
    const said = "This line is already disputed for that week.";
    const err = kpiErrorFromHttp(422, { success: false, error: { code: "VALIDATION_ERROR", message: said, details: { errors: { line: [said] } } } });
    assert.equal(err.code, "VALIDATION");
    assert.equal(err.fieldMessage("line"), said);
    assert.equal(err.messageOutside("reason"), said);
    assert.equal(err.messageOutside("line"), null);
  });

  it("matches a file's own message to the files field", () => {
    const err = kpiErrorFromHttp(422, { message: "x", errors: { "files.1": ["Too big."] } });
    assert.equal(err.fieldMessage("files"), "Too big.");
  });

  it("tells Hiring being down from our own connection failing", () => {
    const down = kpiErrorFromHttp(503, { error: { code: "SERVICE_BUSY", message: "Hiring isn't answering." } });
    assert.equal(down.code, "UNAVAILABLE");
    assert.equal(down.serverMessage, "Hiring isn't answering.");
    assert.equal(down.retryable, true);
    assert.equal(kpiErrorFromHttp(502, { error: { code: "NETWORK_ERROR", message: "Unable to reach" } }).code, "NETWORK");
    assert.equal(kpiErrorFromHttp(403, { message: "Forbidden" }).retryable, false);
    assert.equal(kpiErrorFromHttp(429, {}, "12").retryAfterSeconds, 12);
  });
});

describe("files, numbers and the cache", () => {
  it("accepts the guide's file types up to 50 MB", () => {
    assert.equal(problemWith({ name: "IMG_1.HEIC", size: 10 }), null);
    assert.equal(problemWith({ name: "clip.mov", size: 50 * 1024 * 1024 }), null);
    assert.equal(problemWith({ name: "clip.mov", size: 50 * 1024 * 1024 + 1 }), "size");
    assert.equal(problemWith({ name: "notes.docx", size: 10 }), "type");
    assert.equal(problemWith({ name: "a.png", size: 0 }), "empty");
    assert.equal(kindOf("IMG_1.HEIC"), "heic");
    assert.equal(kindOf("x", "video/mp4"), "video");
  });

  it("makes a link only from a web address", () => {
    assert.equal(safeFileUrl("javascript:alert(1)"), null);
    assert.equal(safeFileUrl("https://x.test/a.png"), "https://x.test/a.png");
  });

  it("prints signs and never more decimals than sent", () => {
    // The invisible mark keeps the sign in front of the number in Arabic text.
    assert.equal(points(-10.5), "\u200E\u221210.5");
    assert.equal(signedPoints(10.5), "\u200E+10.5");
    assert.equal(signedPoints(0), "0");
    assert.equal(points(63), "63");
    assert.equal(share(10, 30) > 33 && share(10, 30) < 34, true);
    assert.equal(share(40, 30), 100);
    assert.equal(share(5, 0), 0);
  });

  it("forgets after two minutes and after a write", () => {
    writeCache("k", 1, 0);
    assert.deepEqual(readCache("k", 119_000), { value: 1, at: 0 });
    assert.equal(readCache("k", 121_000), null);
    writeCache("k", 1, 0);
    clearKpiCache();
    assert.equal(readCache("k", 1), null);
  });

  it("keeps what a write can't have moved", () => {
    writeCache("numbers", 1, 0);
    writeCache("people", 2, 0);
    clearKpiCache((key) => key !== "people");
    assert.equal(readCache("numbers", 1), null);
    assert.equal(readCache("people", 1)?.value, 2);
  });

  it("lets a read notice that something was saved while it was on its way", () => {
    const before = writesSoFar();
    clearKpiCache(() => false);
    assert.notEqual(writesSoFar(), before);
  });
});

describe("who a new payment would change", () => {
  const { managers } = toPeriodKpiResponse(PERIOD_ANSWER);
  const [ana, ben] = managers;
  const row = (id: number, name: string, kpi: number | null) => ({ user_id: id, name, position: "Store Manager", base: kpi, flex: 0, bonus: 0, kpi });
  const kinds = (list: ReturnType<typeof changesSince>) => list.map((c) => `${c.name} ${c.kind}`);

  it("trusts the API's own difference", () => {
    const version = ana.paid?.version ?? 0;
    const same = { ...ana, paid: ana.paid && { ...ana.paid, difference: 0 } };
    assert.deepEqual(kinds(changesSince([same], { version, managers: [row(1, "Ana", 1)] })), []);
    assert.deepEqual(kinds(changesSince(managers, null)), ["Ana moved", "Ben added"]);
  });

  it("sees a KPI that went away, though its difference is missing", () => {
    const gone = { ...ana, kpi: null, paid: ana.paid && { ...ana.paid, kpi: 70, difference: null } };
    assert.equal(changedSincePaid(gone), true);
    assert.deepEqual(changesSince([gone], { version: gone.paid?.version ?? 0, managers: [row(1, "Ana", 70)] }), [
      { user_id: 1, name: "Ana", kind: "moved", difference: null, before: 70, now: null },
    ]);
  });

  it("sees somebody who was paid but is not in the period any more", () => {
    assert.deepEqual(kinds(changesSince([], { version: 1, managers: [row(9, "Dee", 60)] })), ["Dee left"]);
  });

  it("finds nothing right after a save, while the managers still know the version before", () => {
    const version = (ana.paid?.version ?? 0) + 1;
    assert.deepEqual(changesSince(managers, { version, managers: [row(1, ana.name, ana.kpi), row(2, ben.name, ben.kpi)] }), []);
  });

  it("goes by the managers when they already know a newer version", () => {
    assert.deepEqual(kinds(changesSince(managers, { version: 0, managers: [] })), ["Ana moved", "Ben added"]);
  });
});

describe("saving a whole list", () => {
  const data = toPeriodKpiResponse(PERIOD_ANSWER);

  it("keeps somebody who was added by another person meanwhile", () => {
    const edit = editOf(["2"], ["2", "5"]);
    assert.deepEqual(withEdit(["2", "7"], edit), ["2", "7", "5"]);
    assert.deepEqual(withEdit(["2", "5"], edit), ["2", "5"]);
  });

  it("removes only who was removed here", () => {
    assert.deepEqual(withEdit(["2", "5", "7"], editOf(["2", "5"], ["5"])), ["5", "7"]);
    assert.equal(sameMembers(["1", "2"], ["2", "1"]), true);
    assert.equal(sameMembers(["1"], ["2"]), false);
  });

  it("sends the full list of who ran a store, with a name the system added meanwhile", () => {
    // Opened empty, the specialist adds Ahmed (1); the system filled in Ahmed and Sami (2) since.
    assert.deepEqual(ranList(["1", "2"], [], ["1"]), ["1", "2"]);
    assert.deepEqual(ranList([], [], ["1"]), ["1"]);
  });

  it("only empties who ran a store when the list on screen is empty", () => {
    assert.deepEqual(ranList(["1"], ["1"], []), []);
    // Somebody else removed 1 while 2 was being removed here: 1 is still the list on screen.
    assert.deepEqual(ranList(["2"], ["1", "2"], ["1"]), ["1"]);
    // Emptied here, but a name arrived meanwhile: that person is not dropped unseen.
    assert.deepEqual(ranList(["1", "2"], ["1"], []), ["2"]);
  });

  it("suggests waiting while the system may still fill a week in", () => {
    const over = { week_start: "2026-10-13", is_over: true };
    // Monday, the last day: the server still says it isn't over.
    assert.equal(fillOf({ ...over, is_over: false }, "2026-10-19"), "later");
    // Tuesday morning, before the first try, and every day until the next week has ended.
    assert.equal(fillOf(over, "2026-10-20"), "recent");
    assert.equal(fillOf(over, "2026-10-26"), "recent");
    assert.equal(fillOf(over, "2026-10-27"), null);
  });

  it("shows what was saved even when the new numbers don't load", () => {
    assert.deepEqual(doublerIds(withDoublers(data, [5, 7])), [5, 7]);
    assert.deepEqual(doublerIds(withDoublers(data, [])), []);
    const ran = withRan(data, "2026-10-13", "03795-00001", [{ id: 2, name: "Ben" }]);
    assert.deepEqual(whoRan(ran).get(ranKey("2026-10-13", "03795-00001")), [{ id: 2, name: "Ben" }]);
    // A second correction keeps the first.
    const twice = withRan(ran, "2026-10-13", "03795-00002", []);
    assert.equal(whoRan(twice).get(ranKey("2026-10-13", "03795-00001"))?.length, 1);
  });

  it("puts the saved weeks in order, with an end for a new one", () => {
    const weeks = withWeeks(data, ["2026-10-20", "2026-10-13"], "2026-10-22").weeks;
    assert.deepEqual(weeks.map((w) => [w.week_start, w.week_end, w.is_over]), [
      ["2026-10-13", "2026-10-19", true],
      ["2026-10-20", "2026-10-26", false],
    ]);
  });

  it("reads the saved list from the answer, else keeps what was sent", () => {
    assert.deepEqual(savedIds({ user_ids: [2, "5"] }, [2]), [2, 5]);
    assert.deepEqual(savedIds({}, [2]), [2]);
    assert.deepEqual(savedIds({ user_ids: [] }, [2]), []);
    assert.deepEqual(savedWeeks({ weeks: ["2026-10-13T00:00:00Z"] }, []), ["2026-10-13"]);
    assert.deepEqual(savedWeeks({ weeks: [{ week_start: "2026-10-13" }] }, []), ["2026-10-13"]);
    assert.deepEqual(savedWeeks(null, ["2026-10-13"]), ["2026-10-13"]);
  });

  it("knows which failures may have been saved after all", () => {
    assert.deepEqual((["TIMEOUT", "NETWORK", "SERVER"] as const).map((code) => new KpiError(code).mayHaveLanded), [true, true, true]);
    assert.deepEqual((["VALIDATION", "UNAVAILABLE", "FORBIDDEN"] as const).map((code) => new KpiError(code).mayHaveLanded), [false, false, false]);
  });
});

describe("the disputes list after a decision", () => {
  const page = (ids: number[], total: number, current_page = 1) =>
    toDisputePage({ data: ids.map((id) => ({ ...DISPUTE, id })), current_page, last_page: Math.ceil(total / 20), per_page: 20, total });

  it("takes a decided one off the waiting list and the count", () => {
    const after = withoutDispute(page([1, 2], 41), 1);
    assert.deepEqual([after.data.map((d) => d.id), after.total, after.last_page], [[2], 40, 2]);
    // Decided from another page: the count still drops, never below zero.
    assert.equal(withoutDispute(page([1, 2], 41), 99).total, 40);
    assert.equal(withoutDispute(page([], 0), 1).total, 0);
  });

  it("keeps it in the full list, with its answer", () => {
    const [first] = page([1], 1).data;
    assert.equal(withDispute(page([1, 2], 2), { ...first, status: "approved" }).data[0].status, "approved");
  });

  it("asks for more only when the page runs low and there are more", () => {
    assert.equal(needsMoreDisputes(page([1, 2, 3], 30)), false);
    assert.equal(needsMoreDisputes(page([1, 2], 30)), true);
    assert.equal(needsMoreDisputes(page([1, 2], 2)), false);
    assert.equal(needsMoreDisputes(page([1], 21, 2)), false);
  });
});
