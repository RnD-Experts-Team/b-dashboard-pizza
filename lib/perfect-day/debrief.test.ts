import assert from "node:assert/strict";
import { test } from "node:test";
import type { TaskInstance } from "@/types/perfect-day.types";
import { debriefToFill, neededDebriefs, withNote, wroteRecently, writtenDebriefs } from "./debrief";

const NOW = Date.parse("2026-12-24T22:00:00Z");
const task = (id: number, over: Partial<TaskInstance> = {}): TaskInstance =>
  ({
    id,
    template: { slug: "debrief" },
    status: "open",
    source_type: "calendar",
    business_date: "2026-12-24",
    appears_at: "2026-12-24T18:00:00Z",
    due_at: "2026-12-24T22:00:00Z",
    created_by: null,
    completed_by: null,
    completed_at: null,
    ...over,
  }) as TaskInstance;
const done = (id: number, userId: number, at: string, over: Partial<TaskInstance> = {}) =>
  task(id, { status: "done", completed_by: { id: userId, name: "A" }, completed_at: at, ...over });

test("a morning debrief goes into today's, not last night's unwritten one", () => {
  const morning = Date.parse("2026-12-25T15:00:00Z");
  const lastNight = task(1, { source_type: "store_close", due_at: "2026-12-25T04:00:00Z" });
  const today = task(2, { appears_at: "2026-12-25T05:00:00Z", due_at: "2026-12-25T21:00:00Z" });
  assert.equal(debriefToFill([lastNight, today], 7, morning)?.id, 2);
  // Just after closing it is still last night's.
  assert.equal(debriefToFill([lastNight, today], 7, Date.parse("2026-12-25T05:30:00Z"))?.id, 1);
});

test("a debrief goes into the open one due closest to now that has appeared", () => {
  const later = task(1, { due_at: "2026-12-25T04:00:00Z" });
  const upcoming = task(3, { appears_at: "2026-12-25T00:00:00Z", due_at: "2026-12-24T21:00:00Z" });
  assert.equal(debriefToFill([later, task(2), upcoming], 7, NOW)?.id, 2);
  assert.equal(debriefToFill([upcoming, done(4, 7, "2026-12-24T20:00:00Z")], 7, NOW), null);
});

test("a report someone else opened is left to them, my own is reused", () => {
  const mine = task(1, { source_type: "report_it", created_by: { id: 7, name: "Me" } });
  const theirs = task(2, { source_type: "report_it", created_by: { id: 8, name: "B" }, due_at: "2026-12-24T20:00:00Z" });
  assert.equal(debriefToFill([theirs, mine], "7", NOW)?.id, 1);
});

test("only my own debrief of the last 12 hours lets me log out", () => {
  assert.equal(wroteRecently([done(1, 8, "2026-12-24T21:00:00Z")], 7, NOW), false);
  assert.equal(wroteRecently([done(1, 7, "2026-12-24T09:59:00Z")], 7, NOW), false);
  assert.equal(wroteRecently([done(1, 7, "2026-12-24T10:01:00Z")], "7", NOW), true);
  assert.equal(wroteRecently([task(1)], 7, NOW), false);
});

test("the day needs two; extra ones are listed but not counted", () => {
  const list = [done(1, 7, "2026-12-24T20:00:00Z"), task(2, { source_type: "store_close" }), done(3, 7, "2026-12-24T21:00:00Z", { source_type: "report_it" })];
  assert.deepEqual(neededDebriefs(list, "2026-12-24"), { done: 1, total: 2 });
  assert.deepEqual(writtenDebriefs(list).map((t) => t.id), [3, 1]);
});

test("pasting the notepad never wipes what is written", () => {
  assert.equal(withNote("", " note \n"), "note");
  assert.equal(withNote("Busy lunch.\n", "note"), "Busy lunch.\n\nnote");
});
