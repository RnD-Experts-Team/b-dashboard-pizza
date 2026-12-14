/**
 * The stations' live rows on the manager page: the message is split into parts and put back
 * together, a send applies only once whole, the newest send's copy of a row stands, and the
 * rows stay after the tile leaves. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LIVE_ROWS_PER_PART, liveRowsParts, parseLiveRowsMsg } from "@/components/screen-project/station/live-rows";
import { stationLive } from "./station-live";
import type { WitnessSegment } from "@/lib/station-witness/recorder";

const START = Date.parse("2026-12-10T13:00:00Z");
const MS = 1_000;
const ULID_PREFIX = "01JF3Y6Z8K";
const ULID_TAIL = 16;
const EXTRA_ROWS = 5;
const SHORT_S = 10;
const EXTENDED_S = 30;
const STALE_S = 12;
const SEND_1 = 5_000;
const SEND_2 = 7_000;
const OLDER_SEND = 6_000;
const SEND_3 = 9_000;
const LATENCY = 100;
const TWO_PARTS = 2;

const ulid = (n: number) => `${ULID_PREFIX}${String(n).padStart(ULID_TAIL, "0")}`;
const row = (n: number, endS: number): WitnessSegment => ({
  id: ulid(n),
  kind: "talk",
  state: "42",
  started_at: new Date(START).toISOString(),
  ended_at: new Date(START + endS * MS).toISOString(),
});
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const rowsOf = (count: number) => Array.from({ length: count }, (_, i) => row(i, SHORT_S));

describe("the station-rows message", () => {
  it("splits a send into parts and reads each back", () => {
    const rows = rowsOf(LIVE_ROWS_PER_PART + EXTRA_ROWS);
    const parts = liveRowsParts(rows, SEND_1);
    assert.equal(parts.length, TWO_PARTS);
    assert.deepEqual(parts.flatMap((p) => parseLiveRowsMsg(encode(p))?.rows ?? []), rows);
  });

  it("drops a malformed row, and refuses what is not a rows message", () => {
    const [part] = liveRowsParts([row(1, SHORT_S)], SEND_1);
    const msg = parseLiveRowsMsg(encode({ ...part, rows: [row(1, SHORT_S), { id: "x", kind: "talk" }] }));
    assert.equal(msg?.rows.length, 1);
    assert.equal(parseLiveRowsMsg(encode({ type: "station-witness" })), null);
    assert.equal(parseLiveRowsMsg(new TextEncoder().encode("not json")), null);
  });
});

describe("the live rows store", () => {
  it("applies a send once all its parts arrived, keeps the newest copy, and keeps rows after the tile leaves", () => {
    const rows = rowsOf(LIVE_ROWS_PER_PART + 1);
    const [first, second] = liveRowsParts(rows, SEND_1);
    stationLive.receive("room-a", first, "42", SEND_1 + LATENCY);
    assert.equal(stationLive.snapshot().get("room-a")?.rows.length ?? 0, 0);
    stationLive.receive("room-a", second, "42", SEND_1 + LATENCY);
    assert.equal(stationLive.snapshot().get("room-a")?.rows.length, rows.length);

    // A later send with the first row extended, then an older send: the older one changes nothing.
    stationLive.receive("room-a", liveRowsParts([row(0, EXTENDED_S)], SEND_2)[0], "42", SEND_2 + LATENCY);
    stationLive.receive("room-a", liveRowsParts([row(0, STALE_S)], OLDER_SEND)[0], "42", SEND_2 + LATENCY);
    const kept = () => stationLive.snapshot().get("room-a")?.rows.find((r) => r.id === ulid(0));
    assert.equal(kept()?.ended_at, row(0, EXTENDED_S).ended_at);
    // The station closed the row earlier than it was open to (a talk stretch ends at its last voice): that end stands.
    stationLive.receive("room-a", liveRowsParts([row(0, STALE_S)], SEND_3)[0], "42", SEND_3 + LATENCY);
    assert.equal(kept()?.ended_at, row(0, STALE_S).ended_at);
    assert.equal(stationLive.snapshot().get("room-a")?.at, SEND_3);

    stationLive.end("room-a");
    const after = stationLive.snapshot().get("room-a");
    assert.equal(after?.live, false);
    assert.equal(after?.rows.length, rows.length);
  });
});

describe("a station that stopped sending", () => {
  const STOP_MS = 30_000;
  const EVERY_MS = 2_000;
  it("holds the counter at its last send before the stop until a few sends have come since", () => {
    const send = (at: number) => stationLive.receive("room-gap", liveRowsParts([row(1, SHORT_S)], at)[0], "42", at + LATENCY);
    const heldAt = () => stationLive.snapshot().get("room-gap")?.heldAt ?? null;
    send(SEND_1);
    send(SEND_1 + EVERY_MS);
    assert.equal(heldAt(), null);
    const resumed = SEND_1 + EVERY_MS + STOP_MS;
    send(resumed);
    assert.equal(heldAt(), SEND_1 + EVERY_MS);
    send(resumed + EVERY_MS);
    send(resumed + 2 * EVERY_MS);
    assert.equal(heldAt(), SEND_1 + EVERY_MS);
    send(resumed + 3 * EVERY_MS);
    assert.equal(heldAt(), null);
  });
});
