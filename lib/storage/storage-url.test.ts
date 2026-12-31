import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { categoryParam, parseStorageTab, readMovementFilters, toMovementApiFilters } from "./storage-url";

describe("storage URL", () => {
  it("reads the category filter: an id, none, or nothing", () => {
    assert.equal(categoryParam("7"), 7);
    assert.equal(categoryParam("none"), "none");
    assert.equal(categoryParam("0"), undefined);
    assert.equal(categoryParam("abc"), undefined);
    assert.equal(categoryParam(null), undefined);
  });

  it("knows the Categories tab and falls back to Stock", () => {
    assert.equal(parseStorageTab("categories"), "categories");
    assert.equal(parseStorageTab("nope"), "stock");
  });

  it("narrows the history to one technician", () => {
    const filters = readMovementFilters(new URLSearchParams("who=4"));
    assert.deepEqual(toMovementApiFilters(filters).done_by_technician_ids, [4]);
  });
});
