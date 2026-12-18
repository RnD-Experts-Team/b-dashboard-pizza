import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ARRIVAL_DELAY_MS,
  LATE_HEADS_UP_MS,
  addArrival,
  arrivalFromNotification,
  arrivalProgress,
  arrivalStep,
  dropArrivalIds,
  postponeArrival,
  reconcileArrival,
  type ArrivalState,
} from "./arrival";

const T0 = 1_000_000;
const TICK = 500;
const MINUTE = 60_000;
const HALF = 0.5;
const HALF_MINUTE = MINUTE * HALF;
const TWICE = 1 + 1;
/** Random spread: none, so the due time is exactly the delay. */
const NO_SPREAD = 0;

/** Four announcement ids. */
const [A, B, C, D] = Array.from({ length: TWICE * TWICE }, (_, i) => i + 1);
const COURSE_ID = 12;
const STRING_ID = 7;
const LINK_ID = 9;

const item = (id: number, title = `A${id}`) => ({ id, title, colorStart: null, colorEnd: null });
const unseen = (id: number, seen = false) => ({ id, title: `A${id}`, seen, color_start: null, color_end: null });

type Clock = { s: ArrivalState; shown: number; openedAt: number | null };

/** Runs the notice's clock like the component does: one step every TICK. */
function run(state: ArrivalState, from: number, until: number, visibleAt: (t: number) => boolean) {
  const ticks = Array.from({ length: Math.floor((until - from) / TICK) + 1 }, (_, i) => from + i * TICK);
  return ticks.reduce<Clock>(
    (clock, t) => {
      if (clock.openedAt !== null) return clock;
      const step = arrivalStep(clock.s, t, visibleAt(t));
      if (step.kind === "headsUp") {
        return { ...clock, s: { ...clock.s, headsUpShownMs: clock.s.headsUpShownMs + TICK }, shown: clock.shown + TICK };
      }
      if (step.kind === "postpone") return { ...clock, s: postponeArrival(clock.s, step.dueAt, t) };
      if (step.kind === "open") return { ...clock, openedAt: t };
      return clock;
    },
    { s: state, shown: 0, openedAt: null },
  );
}

describe("arrivalFromNotification", () => {
  it("reads a created / updated announcement, targeted ones included", () => {
    const n = { type: "announcement.created", title: "Open meeting", data: { announcement_id: COURSE_ID, color_start: "#f00" } };
    assert.deepEqual(arrivalFromNotification(n), { id: COURSE_ID, title: "Open meeting", colorStart: "#f00", colorEnd: null });
    assert.equal(arrivalFromNotification({ ...n, type: "announcement.updated" })?.id, COURSE_ID);
  });

  it("accepts a string id and falls back to the action link", () => {
    assert.equal(arrivalFromNotification({ type: "announcement.created", data: { announcement_id: String(STRING_ID) } })?.id, STRING_ID);
    assert.equal(arrivalFromNotification({ type: "announcement.created", action_url: `/announcements/${LINK_ID}`, data: {} })?.id, LINK_ID);
    assert.equal(arrivalFromNotification({ type: "announcement.created", action_url: `/announcements/${LINK_ID}x`, data: {} }), null);
  });

  it("ignores everything else", () => {
    assert.equal(arrivalFromNotification({ type: "announcement.mention", data: { announcement_id: C } }), null);
    assert.equal(arrivalFromNotification({ type: "task_due", data: { announcement_id: C } }), null);
    assert.equal(arrivalFromNotification({ type: "announcement.created", data: {} }), null);
  });
});

describe("arrivalStep", () => {
  it("shows the heads-up from the first second, then opens after the wait", () => {
    const s = addArrival(null, item(A), T0, NO_SPREAD);
    assert.equal(arrivalStep(s, T0 + TICK, true).kind, "headsUp");
    const { openedAt, shown } = run(s, T0, T0 + TWICE * ARRIVAL_DELAY_MS, () => true);
    assert.equal(openedAt, T0 + ARRIVAL_DELAY_MS);
    assert.ok(shown >= ARRIVAL_DELAY_MS - TICK);
  });

  it("never opens while hidden, and warns first when the tab comes back late", () => {
    const s = addArrival(null, item(A), T0, NO_SPREAD);
    const back = T0 + ARRIVAL_DELAY_MS + MINUTE;
    assert.equal(arrivalStep(s, back - TICK, false).kind, "wait");
    const { openedAt, shown } = run(s, T0, back + MINUTE, (t) => t >= back);
    assert.ok(openedAt !== null && openedAt >= back + LATE_HEADS_UP_MS);
    assert.ok(shown >= LATE_HEADS_UP_MS);
  });
});

describe("addArrival", () => {
  it("several close together: one countdown, the count grows, the newest names it", () => {
    const first = addArrival(null, item(A), T0, HALF);
    const both = addArrival(addArrival(first, item(B, "Meeting"), T0 + HALF_MINUTE), item(B), T0 + MINUTE);
    assert.equal(both.dueAt, first.dueAt);
    assert.equal(both.startedAt, T0);
    assert.deepEqual(both.ids, [A, B]);
    assert.equal(both.title, `A${B}`);
  });
});

describe("arrivalProgress", () => {
  it("fills from the start of the countdown to its end", () => {
    const s = addArrival(null, item(A), T0, NO_SPREAD);
    assert.equal(arrivalProgress(s, T0), 0);
    assert.equal(arrivalProgress(s, T0 + ARRIVAL_DELAY_MS * HALF), HALF);
    assert.equal(arrivalProgress(s, T0 + TWICE * ARRIVAL_DELAY_MS), 1);
  });
});

describe("reconcileArrival", () => {
  it("starts a heads-up for unseen ones that were missed (not in the queue)", () => {
    const s = reconcileArrival(null, [unseen(A), unseen(B), unseen(C, true)], new Set([A]), T0, NO_SPREAD);
    assert.deepEqual(s?.ids, [B]);
    assert.equal(s?.dueAt, T0 + ARRIVAL_DELAY_MS);
  });

  it("keeps the running countdown, adds new ones and drops ones read elsewhere", () => {
    const running = addArrival(addArrival(null, item(A), T0, NO_SPREAD), item(B), T0);
    const s = reconcileArrival(running, [unseen(B), unseen(D)], new Set(), T0 + MINUTE, NO_SPREAD);
    assert.deepEqual(s?.ids, [B, D]);
    assert.equal(s?.dueAt, running.dueAt);
  });

  it("nothing unseen: nothing waits", () => {
    assert.equal(reconcileArrival(addArrival(null, item(A), T0, NO_SPREAD), [], new Set(), T0), null);
    assert.equal(reconcileArrival(null, [unseen(A)], new Set([A]), T0), null);
  });
});

describe("dropArrivalIds", () => {
  it("drops read ones and ends the wait when none is left", () => {
    const s = addArrival(addArrival(null, item(A), T0, NO_SPREAD), item(B), T0);
    assert.deepEqual(dropArrivalIds(s, [A])?.ids, [B]);
    assert.equal(dropArrivalIds(s, [A, B]), null);
    assert.equal(dropArrivalIds(s, []), s);
  });
});
