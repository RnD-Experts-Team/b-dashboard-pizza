/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * Successor chains: any length, compressed on lookup, safe against a cycle. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { latestSuccessor } from "./successors";

/** More page gaps than the old 64-hop limit allowed. */
const LONG_CHAIN = 500;

function chain(length: number): Map<string, string> {
  const map = new Map<string, string>();
  for (let i = 0; i < length; i++) map.set(`id${i}`, `id${i + 1}`);
  return map;
}

describe("successor chains", () => {
  it("an id with no successor is itself", () => {
    assert.equal(latestSuccessor(new Map(), "a"), "a");
  });

  it("a chain longer than 64 hops still reaches the live continuation", () => {
    assert.equal(latestSuccessor(chain(LONG_CHAIN), "id0"), `id${LONG_CHAIN}`);
  });

  it("the walked path is compressed: every visited id now points straight at the end", () => {
    const map = chain(LONG_CHAIN);
    latestSuccessor(map, "id0");
    for (let i = 0; i < LONG_CHAIN; i++) assert.equal(map.get(`id${i}`), `id${LONG_CHAIN}`);
    // A later split adds one hop at the end: the old id is two hops away, then one again.
    map.set(`id${LONG_CHAIN}`, "next");
    assert.equal(latestSuccessor(map, "id0"), "next");
    assert.equal(map.get("id0"), "next");
  });

  it("a cycle ends the walk instead of looping", () => {
    const map = new Map([["a", "b"], ["b", "a"]]);
    assert.ok(["a", "b"].includes(latestSuccessor(map, "a")));
  });
});
