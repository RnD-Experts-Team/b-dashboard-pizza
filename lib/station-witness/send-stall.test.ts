/** "In the call but sending nothing". Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NO_SEND_STATE,
  SEND_CHECK_MS,
  SEND_STALL_MS,
  nextSendState,
  packetsSentOf,
  unknownToServer,
  type SendLook,
  type SendState,
} from "./send-stall";

const START = 0;
const CHECK = SEND_CHECK_MS;
const STALL = SEND_STALL_MS;
const LATER = STALL + STALL;
const FIRST_COUNT = 100;
const MORE = 800;
const SMALL_COUNT = 3;
const A = 10;
const B = 5;
const C = 7;
const IGNORED = 99;

const base: SendLook = { now: START, connected: true, publishing: true, watched: true, packets: FIRST_COUNT, unknownToServer: false };
const run = (looks: Array<Partial<SendLook>>): SendState =>
  looks.reduce<SendState>((state, look) => nextSendState(state, { ...base, ...look }), NO_SEND_STATE);

describe("send stall", () => {
  it("packets moving: never stalled", () => {
    const looks = [START, STALL, LATER].map((now, i) => ({ now, packets: FIRST_COUNT + i * MORE }));
    assert.equal(run(looks).stalledSince, null);
  });

  it("packets flat for the stall time while watched: stalled from that moment", () => {
    const moved = FIRST_COUNT + MORE;
    const s = run([{ now: START }, { now: CHECK, packets: moved }, { now: CHECK + STALL - 1, packets: moved }]);
    assert.equal(s.stalledSince, null);
    assert.equal(nextSendState(s, { ...base, now: CHECK + STALL, packets: moved }).stalledSince, CHECK + STALL);
  });

  it("stays stalled while flat; packets moving again clear it", () => {
    const stalled = run([{ now: START }, { now: STALL }, { now: STALL + CHECK }]);
    assert.equal(stalled.stalledSince, STALL);
    assert.equal(nextSendState(stalled, { ...base, now: LATER, packets: FIRST_COUNT + MORE }).stalledSince, null);
  });

  it("not judged: nobody watching, nothing published, not connected", () => {
    const offs: Array<Partial<SendLook>> = [{ watched: false }, { publishing: false }, { connected: false }];
    offs.forEach((off) => {
      assert.equal(run([{ now: START }, { now: LATER, ...off }]).stalledSince, null, JSON.stringify(off));
      assert.equal(run([{ now: START, ...off }, { now: LATER, ...off }]).stalledSince, null, JSON.stringify(off));
    });
  });

  it("stats unreadable (no sender) for the stall time: stalled", () => {
    const s = run([{ now: START, packets: null }, { now: STALL - 1, packets: null }]);
    assert.equal(s.stalledSince, null);
    assert.equal(nextSendState(s, { ...base, now: STALL, packets: null }).stalledSince, STALL);
  });

  it("packets moving on tracks the server does not list: stalled all the same", () => {
    const looks = [START, CHECK, STALL].map((now, i) => ({ now, packets: FIRST_COUNT + i * MORE, unknownToServer: true }));
    assert.equal(run(looks).stalledSince, STALL);
  });

  it("a first readable count after unreadable restarts the clock without clearing a stall", () => {
    const stalled = run([{ now: START, packets: null }, { now: STALL, packets: null }]);
    const readable = nextSendState(stalled, { ...base, now: STALL + CHECK });
    assert.equal(readable.stalledSince, STALL);
    assert.equal(readable.movedAt, STALL + CHECK);
    assert.equal(nextSendState(readable, { ...base, now: LATER, packets: FIRST_COUNT + MORE }).stalledSince, null);
  });

  it("a count that goes down (track replaced) restarts the clock, without clearing a stall", () => {
    const stalled = run([{ now: START }, { now: STALL }]);
    const reset = nextSendState(stalled, { ...base, now: STALL + CHECK, packets: SMALL_COUNT });
    assert.equal(reset.stalledSince, STALL);
    assert.equal(reset.movedAt, STALL + CHECK);
  });
});

describe("packets sent", () => {
  const report = (entries: object[]) => new Map(entries.map((e, i) => [String(i), e]));
  it("sums outbound-rtp packetsSent over all reports", () => {
    const reports = [
      report([{ type: "outbound-rtp", packetsSent: A }, { type: "outbound-rtp", packetsSent: B }, { type: "candidate-pair", packetsSent: IGNORED }]),
      undefined,
      report([{ type: "outbound-rtp", packetsSent: C }]),
    ];
    assert.equal(packetsSentOf(reports), A + B + C);
  });
  it("none readable: null", () => {
    assert.equal(packetsSentOf([undefined, report([{ type: "inbound-rtp", packetsReceived: SMALL_COUNT }])]), null);
  });
});

describe("unknown to the server", () => {
  it("an own track the server does not list", () => {
    assert.equal(unknownToServer(["TR_cam", "TR_mic"], ["TR_mic"]), true);
    assert.equal(unknownToServer(["TR_cam"], []), true);
  });
  it("all listed, nothing published, or the server has not said yet: false", () => {
    assert.equal(unknownToServer(["TR_cam", "TR_mic"], ["TR_mic", "TR_cam"]), false);
    assert.equal(unknownToServer([], []), false);
    assert.equal(unknownToServer(["TR_cam"], null), false);
    assert.equal(unknownToServer([""], []), false);
  });
});
