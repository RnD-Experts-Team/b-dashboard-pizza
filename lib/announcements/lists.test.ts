import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeAnnouncement } from "./normalize";
import { feedItemsOf, unseenQueueOf, uniqueById, type AckContext } from "./lists";

function post(id: number, over: Record<string, unknown> = {}) {
  return normalizeAnnouncement({
    id,
    title: `Post ${id}`,
    body: "<p>x</p>",
    created_at: `2026-12-29T18:${String(10 + id).padStart(2, "0")}:00.000000Z`,
    seen: false,
    ...over,
  });
}

const required = { id: 1, text: "Why?", required: true, my_answer: null, answered_at: null, answers_count: 0 };

function ctx(over: Partial<AckContext> = {}): AckContext {
  return { inflight: new Set(), ackedAt: new Map(), startedAt: 1_000, ...over };
}

describe("uniqueById", () => {
  it("keeps the first row of an id and the order of the rest", () => {
    const a = post(1);
    const b = post(2);
    const again = post(1, { title: "Again" });
    assert.deepEqual(uniqueById([a, b, again]).map((x) => x.title), ["Post 1", "Post 2"]);
  });

  it("leaves a list without repeats alone", () => {
    const list = [post(3), post(2), post(1)];
    assert.deepEqual(uniqueById(list).map((x) => x.id), [3, 2, 1]);
  });
});

describe("unseenQueueOf", () => {
  it("is oldest first and never lists a post twice", () => {
    const queue = unseenQueueOf([post(3), post(1), post(3), post(2)], ctx());
    assert.deepEqual(queue.map((x) => x.id), [1, 2, 3]);
  });

  it("drops a post that is seen, and keeps one whose required question is unanswered", () => {
    const queue = unseenQueueOf(
      [post(1, { seen: true }), post(2, { seen: true, question: required }), post(3)],
      ctx(),
    );
    assert.deepEqual(queue.map((x) => x.id), [2, 3]);
  });

  it("a reader who may write announcements is not brought a seen post back for a required question", () => {
    const items = [post(1, { seen: true, question: required }), post(2, { seen: true }), post(3)];
    assert.deepEqual(unseenQueueOf(items, ctx({ exempt: true })).map((x) => x.id), [3]);
    // A normal reader still gets it back, and so does anyone when `exempt` is left out.
    assert.deepEqual(unseenQueueOf(items, ctx({ exempt: false })).map((x) => x.id), [1, 3]);
    assert.deepEqual(unseenQueueOf(items, ctx()).map((x) => x.id), [1, 3]);
  });

  it("an unseen post with a required question is still queued for a reader who may write announcements", () => {
    // They can answer it and press Got it at once; it simply never comes back once seen.
    const queue = unseenQueueOf([post(1, { question: required })], ctx({ exempt: true }));
    assert.deepEqual(queue.map((x) => x.id), [1]);
  });

  it("an optional question never brings a seen post back", () => {
    const optional = { ...required, required: false };
    assert.deepEqual(unseenQueueOf([post(1, { seen: true, question: optional })], ctx()), []);
  });

  it("drops a post whose mark-seen request is still running", () => {
    const queue = unseenQueueOf([post(1), post(2)], ctx({ inflight: new Set([1]) }));
    assert.deepEqual(queue.map((x) => x.id), [2]);
  });

  it("a late answer must not put back a post closed after the request was sent", () => {
    // The request left at 1000; "Got it" was confirmed at 1500, so the answer still says unseen.
    const queue = unseenQueueOf([post(1), post(2)], ctx({ ackedAt: new Map([[1, 1_500]]) }));
    assert.deepEqual(queue.map((x) => x.id), [2]);
  });

  it("a post closed BEFORE the request was sent and still unseen is believed (it came back on purpose)", () => {
    const queue = unseenQueueOf([post(1)], ctx({ ackedAt: new Map([[1, 900]]) }));
    assert.deepEqual(queue.map((x) => x.id), [1]);
  });
});

describe("feedItemsOf", () => {
  it("never lists a post twice", () => {
    assert.deepEqual(
      feedItemsOf([post(2), post(1), post(2)], { ackedAt: new Map(), startedAt: 1_000 }).map((x) => x.id),
      [2, 1],
    );
  });

  it("keeps a post closed after the request was sent as seen", () => {
    const items = feedItemsOf([post(1), post(2)], { ackedAt: new Map([[1, 1_200]]), startedAt: 1_000 });
    assert.equal(items.find((x) => x.id === 1)?.seen, true);
    assert.equal(items.find((x) => x.id === 2)?.seen, false);
  });
});
