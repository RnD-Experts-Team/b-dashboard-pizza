import assert from "node:assert/strict";
import test from "node:test";
import { AxiosError, type AxiosResponse } from "axios";
import { errorCodeLabel, parseSchedulingError } from "./errors";

const refusal = (status: number, data: unknown) =>
  new AxiosError("x", undefined, undefined, undefined, { status, data, headers: {} } as AxiosResponse);

test("a punch already over these hours is named, and can be opened", () => {
  const error = parseSchedulingError(
    refusal(409, {
      message: "Marco Rossi already has a punch over these hours: 9:55 AM to 4:05 PM. Nothing was saved.",
      error: { code: "WORKED_TIME_CONFLICT", punches: [{ actual_shift_id: "41", start_time: "09:55", end_time: "16:05" }] },
    }),
  );
  assert.match(error.message, /9:55 AM to 4:05 PM/);
  assert.deepEqual(error.conflictingActualIds, ["41"]);
  assert.equal(error.isForceable, false);
  assert.equal(errorCodeLabel(error.code), "Already recorded");
});

test("a punch at another store has nothing to open here", () => {
  const error = parseSchedulingError(
    refusal(409, { message: "m", error: { code: "WORKED_TIME_CONFLICT", punches: [{ actual_shift_id: null }] } }),
  );
  assert.deepEqual(error.conflictingActualIds, []);
});

test("other failures carry no punches", () => {
  const error = parseSchedulingError(refusal(502, { message: "m", error: { code: "TCP_WRITE_FAILED", detail: "d" } }));
  assert.deepEqual(error.conflictingActualIds, []);
  assert.equal(error.detail, "d");
});
