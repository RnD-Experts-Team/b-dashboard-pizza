import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { BoardGroupKey, GroupView } from "./groups";
import { INTRO_ROWS, introStory } from "./intro";
import type { GroupedTask } from "./sort";

const task = (id: number) => ({ kind: "task", id }) as unknown as GroupedTask;
const group = (key: BoardGroupKey, ...ids: number[]): GroupView => ({
  key,
  count: ids.length,
  meta: null,
  entries: ids.map((id) => ({ kind: "item", key: `i${id}`, item: task(id) })),
});
const ids = (groups: GroupView[]) => introStory(groups).rows.map((row) => row.item.id);

describe("introStory", () => {
  it("leads with late, then due, exceptions and approvals, whatever the list's order", () => {
    assert.deepEqual(ids([group("approve", 9), group("late", 1), group("due", 2)]), [1, 2, 9]);
  });
  it("counts every task but shows only a few", () => {
    const story = introStory([group("late", 1, 2, 3, 4, 5), group("next", 6)]);
    assert.equal(story.kind, "needs");
    assert.equal(story.count, 5);
    assert.equal(story.rows.length, INTRO_ROWS);
  });
  it("shows a bundle once and counts all its members", () => {
    const bundle: GroupView = { key: "late", count: 4, meta: null, entries: [{ kind: "bundle", key: "b", members: [task(1), task(2), task(3)] }, { kind: "item", key: "i4", item: task(4) }] };
    assert.deepEqual(ids([bundle]), [1, 4]);
    assert.equal(introStory([bundle]).count, 4);
  });
  it("shows what comes next when nothing needs anybody, skipping the hour dividers", () => {
    const later: GroupView = { key: "later", count: 1, meta: null, entries: [{ kind: "hour", key: "h", time: "14:00", tasks: 1 }, { kind: "item", key: "i7", item: task(7) }] };
    const story = introStory([later, group("done", 8)]);
    assert.equal(story.kind, "next");
    assert.deepEqual(story.rows.map((row) => row.item.id), [7]);
  });
  it("is clear when only finished work is left", () => {
    assert.deepEqual(introStory([group("done", 1)]), { kind: "clear", count: 0, rows: [] });
  });
});
