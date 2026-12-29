import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isValidActionUrl } from "./action";
import { COURSE_LINK_LABEL, courseActionUrl, courseIdFromActionUrl } from "./course-link";

describe("courseActionUrl", () => {
  it("is an app path the button can open", () => {
    assert.equal(courseActionUrl(7), "/dashboard/courses/7");
    assert.equal(isValidActionUrl(courseActionUrl(7)), true);
  });

  it("fits the button label limit", () => {
    assert.ok(COURSE_LINK_LABEL.length <= 60);
    assert.equal(COURSE_LINK_LABEL, "Open course");
  });
});

describe("courseIdFromActionUrl", () => {
  it("reads the id of a course link", () => {
    assert.equal(courseIdFromActionUrl("/dashboard/courses/7"), 7);
    assert.equal(courseIdFromActionUrl("/dashboard/courses/12345"), 12345);
    assert.equal(courseIdFromActionUrl("  /dashboard/courses/7  "), 7);
  });

  it("takes the one it was built from back", () => {
    for (const id of [1, 9, 10, 4096]) assert.equal(courseIdFromActionUrl(courseActionUrl(id)), id);
  });

  it("accepts an address that already carries a locale", () => {
    assert.equal(courseIdFromActionUrl("/en/dashboard/courses/7"), 7);
    assert.equal(courseIdFromActionUrl("/ar/dashboard/courses/7"), 7);
  });

  it("is null for anything that is not a plain course link", () => {
    for (const other of [
      null,
      undefined,
      "",
      "/dashboard/courses",
      "/dashboard/courses/",
      "/dashboard/courses/abc",
      "/dashboard/courses/0",
      "/dashboard/courses/007",
      "/dashboard/courses/-3",
      "/dashboard/courses/7/lessons/2",
      "/dashboard/courses/7?x=1",
      "/dashboard/other/7",
      "https://example.com/dashboard/courses/7",
      "//evil.com/dashboard/courses/7",
      "/xx/dashboard/courses/7",
    ]) {
      assert.equal(courseIdFromActionUrl(other), null, String(other));
    }
  });
});
