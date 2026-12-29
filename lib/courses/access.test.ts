/** Who sees which Courses tab. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { coursesAccessFor, parseCoursesTab, visibleTabs } from "./access";

describe("visibleTabs", () => {
  const lib = { library: true };

  it("leaves the library out until the server has one", () => {
    assert.deepEqual(visibleTabs(coursesAccessFor(new Set(), []), { library: false }), ["learn"]);
  });

  it("gives every signed-in user their courses and the library, and nothing else", () => {
    assert.deepEqual(visibleTabs(coursesAccessFor(new Set(), []), lib), ["learn", "library"]);
  });

  it("adds the HQ tabs by permission", () => {
    assert.deepEqual(visibleTabs(coursesAccessFor(new Set(["manage courses"]), []), lib), ["learn", "library", "manage"]);
    assert.deepEqual(visibleTabs(coursesAccessFor(new Set(), ["super-admin"]), lib), [
      "learn",
      "library",
      "manage",
      "reports",
      "people",
    ]);
  });

  it("reads the library tab from the URL", () => {
    assert.equal(parseCoursesTab("library"), "library");
  });
});
