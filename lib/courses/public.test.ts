/** Public courses: the Manage filter's URL and what a save sends. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { changedFields } from "./course-form";
import { filtersFromParams, filtersToParams, filtersToQuery } from "./list-url";
import { reportFiltersFromParams, reportFiltersToExportQuery, reportFiltersToParams } from "./report-url";

describe("the public filter", () => {
  it("round-trips through the URL and asks the server with 1 or 0", () => {
    for (const [raw, sent] of [["1", 1], ["0", 0]] as const) {
      const filters = filtersFromParams(new URLSearchParams(`public=${raw}`));
      assert.equal(filtersToParams(filters).get("public"), raw);
      assert.equal(filtersToQuery(filters).public, sent);
    }
  });

  it("is off by default and ignores junk", () => {
    const filters = filtersFromParams(new URLSearchParams("public=yes"));
    assert.equal(filtersToParams(filters).has("public"), false);
    assert.equal("public" in filtersToQuery(filters), false);
  });
});

describe("changedFields: public courses", () => {
  const saved = { title: "A", description: null, cover_url: null, is_public: false, public_in_order: true };
  const cover = { file: null, remove: false };

  it("sends only what changed", () => {
    const draft = { title: "A", description: "", isPublic: true, publicInOrder: true };
    assert.deepEqual(changedFields(saved, draft, cover), { is_public: true });
  });

  it("sends nothing when the form has no public fields", () => {
    assert.deepEqual(changedFields(saved, { title: "A", description: "" }, cover), {});
  });
});

describe("the report's source", () => {
  const self = reportFiltersFromParams(new URLSearchParams("source=self&status=overdue&sort=due_date&store=03795"));

  it("is assigned unless the URL says self, and round-trips", () => {
    assert.equal(reportFiltersFromParams(new URLSearchParams("source=junk")).source, "assigned");
    assert.equal(reportFiltersToParams(self).get("source"), "self");
    assert.equal(reportFiltersToParams({ ...self, source: "assigned" }).has("source"), false);
  });

  it("never asks a self report for anything about due dates (the server answers 422)", () => {
    assert.deepEqual(reportFiltersToExportQuery(self), { source: "self", store: "03795" });
  });

  it("leaves the assigned query as it always was", () => {
    const query = reportFiltersToExportQuery({ ...self, source: "assigned" });
    assert.deepEqual(query, { status: "overdue", store: "03795", sort: "due_date", direction: "asc" });
  });
});
