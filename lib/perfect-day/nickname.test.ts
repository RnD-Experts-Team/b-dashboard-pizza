import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { DisplayStatus, TaskInstance } from "@/types/perfect-day.types";
import { isStepUp, nicknameOf, scoreDay, type DayScore } from "./nickname";
import type { GroupedTask } from "./sort";

const row = (status: DisplayStatus, was_late = false): GroupedTask => ({ kind: "task", id: 1, status, task: { was_late } as TaskInstance });
const cleaning = (status: DisplayStatus, item: string): GroupedTask =>
  ({ kind: "cleaning", id: -1, status, entry: { item: { status: item } } }) as unknown as GroupedTask;
const times = (n: number, one: GroupedTask): GroupedTask[] => Array.from({ length: n }, () => one);
const name = (...rows: GroupedTask[]) => nicknameOf(scoreDay(rows));
const share = (onTime: number, late: number): DayScore => ({ onTime, notOnTime: late, lateNow: late, finishedLate: 0, open: 5 });

describe("scoreDay", () => {
  it("does not judge tasks that are not late yet, skipped or cancelled", () => {
    const score = scoreDay([row("upcoming"), row("soon"), row("due"), row("skipped"), row("cancelled")]);
    assert.deepEqual(score, { onTime: 0, notOnTime: 0, lateNow: 0, finishedLate: 0, open: 3 });
  });
  it("counts late, finished late and missed against the day", () => {
    const score = scoreDay([row("done"), row("waiting_approval"), row("done", true), row("late"), row("missed")]);
    assert.deepEqual(score, { onTime: 2, notOnTime: 3, lateNow: 1, finishedLate: 1, open: 1 });
  });
  it("reads a cleaning task finished late as late", () => {
    const score = scoreDay([cleaning("done", "done"), cleaning("done", "done_late")]);
    assert.equal(score.onTime, 1);
    assert.equal(score.finishedLate, 1);
  });
});

describe("nicknameOf", () => {
  it("has no name for an empty day", () => assert.equal(name(), null));
  it("warms up until three tasks can be judged", () => {
    assert.equal(name(...times(9, row("upcoming"))), "warmingUp");
    assert.equal(name(row("late"), row("late"), row("upcoming")), "warmingUp");
  });
  it("is a legend only when all is done and nothing was late", () => {
    assert.equal(name(...times(5, row("done"))), "legend");
    assert.equal(name(...times(5, row("done")), row("upcoming")), "rockstar");
    assert.equal(name(...times(19, row("done")), row("done", true)), "onFire");
  });
  it("follows the on-time share at each edge", () => {
    assert.equal(nicknameOf(share(9, 1)), "onFire");
    assert.equal(nicknameOf(share(89, 11)), "smooth");
    assert.equal(nicknameOf(share(3, 1)), "smooth");
    assert.equal(nicknameOf(share(74, 26)), "turtle");
    assert.equal(nicknameOf(share(2, 2)), "turtle");
    assert.equal(nicknameOf(share(49, 51)), "snooze");
    assert.equal(nicknameOf(share(1, 3)), "snooze");
    assert.equal(nicknameOf(share(24, 76)), "couch");
    assert.equal(nicknameOf(share(0, 3)), "couch");
  });
  it("is a comeback once every late task is finished, not when they were missed", () => {
    assert.equal(name(row("done"), ...times(4, row("done", true)), row("upcoming")), "comeback");
    assert.equal(name(row("done"), ...times(4, row("done", true)), row("late")), "couch");
    assert.equal(name(row("done"), ...times(4, row("missed")), row("upcoming")), "couch");
  });
});

describe("isStepUp", () => {
  it("tells better from worse", () => {
    assert.equal(isStepUp(null, "couch"), true);
    assert.equal(isStepUp("couch", "comeback"), true);
    assert.equal(isStepUp("rockstar", "smooth"), false);
    assert.equal(isStepUp("smooth", "smooth"), false);
  });
});
