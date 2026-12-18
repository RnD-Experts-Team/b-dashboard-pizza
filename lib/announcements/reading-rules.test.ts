import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readingRulesApply } from "./reading-rules";
import type { Announcement } from "@/types/announcement.types";

const post = (targeted: boolean, requireReading?: boolean) =>
  ({ targeted, settings: { require_reading: requireReading } }) as unknown as Pick<Announcement, "targeted" | "settings">;
const forced = { preview: false, exempt: false };

describe("readingRulesApply", () => {
  it("applies to an ordinary post in the forced popup", () => {
    assert.equal(readingRulesApply(post(false, true), forced), true);
    assert.equal(readingRulesApply(post(false), forced), true);
  });

  it("never applies to a targeted (course / meeting) post, whatever require_reading says", () => {
    assert.equal(readingRulesApply(post(true, true), forced), false);
    assert.equal(readingRulesApply(post(true), forced), false);
  });

  it("keeps the other ways out", () => {
    assert.equal(readingRulesApply(post(false, false), forced), false);
    assert.equal(readingRulesApply(post(false, true), { preview: true, exempt: false }), false);
    assert.equal(readingRulesApply(post(false, true), { preview: false, exempt: true }), false);
  });
});
