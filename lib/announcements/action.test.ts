import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ACTION_URL_MAX, actionProblem, actionTarget, isValidActionUrl } from "./action";

describe("isValidActionUrl", () => {
  it("accepts an app path and an https address", () => {
    assert.equal(isValidActionUrl("/x"), true);
    assert.equal(isValidActionUrl("/dashboard/courses/12"), true);
    assert.equal(isValidActionUrl("https://x"), true);
    assert.equal(isValidActionUrl("https://example.com/a?b=1"), true);
  });

  it("refuses anything that could leave the app or run code", () => {
    assert.equal(isValidActionUrl("//evil.com"), false);
    assert.equal(isValidActionUrl("/\\evil.com"), false);
    assert.equal(isValidActionUrl("javascript:alert(1)"), false);
    assert.equal(isValidActionUrl("http://x"), false);
    assert.equal(isValidActionUrl(""), false);
    assert.equal(isValidActionUrl("https://user:pw@x"), false);
  });

  it("refuses an address longer than the backend takes", () => {
    assert.equal(ACTION_URL_MAX, 500);
    assert.equal(isValidActionUrl(`/${"a".repeat(ACTION_URL_MAX - 1)}`), true);
    assert.equal(isValidActionUrl(`/${"a".repeat(ACTION_URL_MAX)}`), false);
  });
});

describe("actionTarget", () => {
  it("adds the reader's locale to an app path", () => {
    assert.deepEqual(actionTarget("/dashboard/courses/1", "ar"), {
      href: "/ar/dashboard/courses/1",
      external: false,
    });
  });

  it("leaves a path that already has a locale", () => {
    assert.deepEqual(actionTarget("/en/dashboard", "ar"), { href: "/en/dashboard", external: false });
  });

  it("opens an https address outside the app", () => {
    assert.deepEqual(actionTarget("https://x", "en"), { href: "https://x", external: true });
  });

  it("has no target for an invalid address", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "javascript:alert(1)", "http://x"]) {
      assert.equal(actionTarget(bad, "en"), null);
    }
  });
});

describe("actionProblem", () => {
  it("wants the label and the address together, and a valid address", () => {
    assert.equal(actionProblem("", ""), null);
    assert.equal(actionProblem("Open", ""), "pair");
    assert.equal(actionProblem("Open", "http://x"), "url");
    assert.equal(actionProblem("Open", "/x"), null);
  });
});
