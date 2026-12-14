/** sha256Hex against node:crypto. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { sha256Hex } from "./sha256";

/** One block holds up to 55 bytes of message; 56 needs a second block. */
const ONE_BLOCK = 55;
const TWO_BLOCKS = 56;
const LONG = 200;
const CASES = ["", "abc", "01jf3y6z8k0000000000000001|01jf3y6z8k0000000000000002", "x".repeat(ONE_BLOCK), "y".repeat(TWO_BLOCKS), "z".repeat(LONG), "ünïcödé"];

describe("sha256Hex", () => {
  it("matches node:crypto", () => {
    CASES.forEach((text) => assert.equal(sha256Hex(text), createHash("sha256").update(text).digest("hex"), JSON.stringify(text)));
  });
});
