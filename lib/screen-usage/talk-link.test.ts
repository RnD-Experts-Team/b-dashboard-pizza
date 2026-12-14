/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * Talking needs a live link: outages cut it, only a fresh speaking event restarts it. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canCarrySpeaking, disconnectCutAt, initialLink, linkAfterGap, linkStep, speakingEvent } from "./talk-link";

const T = 1_000_000;
const OUTAGE_AT = 1_005_000;
const BACK_AT = 1_009_000;
const DISCONNECT_AT = 1_030_000;

describe("talk link", () => {
  it("connected at mount: the speaking flag can be carried, a start counts", () => {
    const link = initialLink(true, T);
    assert.equal(canCarrySpeaking(link), true);
    assert.equal(speakingEvent(link, true).start, true);
  });

  it("leaving Connected (Reconnecting / SignalReconnecting / Disconnected) cuts talking at that moment", () => {
    const step = linkStep(initialLink(true, T), false, OUTAGE_AT);
    assert.equal(step.cutAt, OUTAGE_AT);
    assert.equal(step.link.up, false);
    assert.equal(step.link.downSince, OUTAGE_AT);
    // A second non-connected state (Reconnecting -> Disconnected) keeps the first moment.
    const again = linkStep(step.link, false, DISCONNECT_AT);
    assert.equal(again.cutAt, null);
    assert.equal(again.link.downSince, OUTAGE_AT);
  });

  it("during the outage a start event is ignored; a stop is never needed to stop", () => {
    const down = linkStep(initialLink(true, T), false, OUTAGE_AT).link;
    assert.equal(speakingEvent(down, true).start, false);
    assert.equal(canCarrySpeaking(down), false);
  });

  it("after Reconnected the stale flag is not trusted: only a fresh start event reopens", () => {
    const down = linkStep(initialLink(true, T), false, OUTAGE_AT).link;
    const back = linkStep(down, true, BACK_AT);
    assert.equal(back.cutAt, null);
    assert.equal(canCarrySpeaking(back.link), false);
    const fresh = speakingEvent(back.link, true);
    assert.equal(fresh.start, true);
    assert.equal(canCarrySpeaking(fresh.link), true);
    assert.equal(speakingEvent(fresh.link, false).start, false);
  });

  it("a Disconnected ends talking when the link was lost, never later than the page was alive", () => {
    const down = linkStep(initialLink(true, T), false, OUTAGE_AT).link;
    assert.equal(disconnectCutAt(down, DISCONNECT_AT), OUTAGE_AT);
    assert.equal(disconnectCutAt(initialLink(true, T), DISCONNECT_AT), DISCONNECT_AT);
    assert.equal(disconnectCutAt(down, T), T);
  });

  it("after a page gap the flag needs a fresh event too", () => {
    const link = linkAfterGap(initialLink(true, T));
    assert.equal(canCarrySpeaking(link), false);
    assert.equal(speakingEvent(link, true).start, true);
  });
});
