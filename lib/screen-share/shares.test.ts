/** The share list's rules (shares.ts). Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addShare, capturesInUse, followTo, keepRooms, markStarted, removeCapture, setFollow, type ShareItem } from "./shares";

const share = (id: string, room: string, extra: Partial<ShareItem> = {}): ShareItem => ({
  id,
  room,
  mode: "link",
  link: null,
  captureId: null,
  follow: false,
  started: true,
  ...extra,
});
const rooms = (list: ShareItem[]) => list.map((s) => `${s.id}@${s.room}`);

describe("the share list", () => {
  it("runs several shares at once, one per station", () => {
    const list = addShare(addShare([], share("a", "make")), share("b", "boh"));
    assert.deepEqual(rooms(list), ["a@make", "b@boh"]);
    assert.deepEqual(rooms(addShare(list, share("c", "make"))), ["b@boh", "c@make"]);
  });

  it("keeps a share on its station when the manager moves, unless it follows them", () => {
    const pinned = [share("a", "make")];
    assert.deepEqual(rooms(followTo(pinned, "boh").list), ["a@make"]);
    const moved = followTo(setFollow(pinned, "a", true), "boh").list;
    assert.deepEqual(rooms(moved), ["a@boh"]);
    assert.equal(moved[0].started, false);
  });

  it("does not move a following share onto a station with a pinned share", () => {
    const list = [share("a", "make", { follow: true }), share("b", "boh")];
    const { list: after, blocked } = followTo(list, "boh");
    assert.deepEqual(rooms(after), ["a@make", "b@boh"]);
    assert.deepEqual(blocked.map((s) => s.id), ["a"]);
  });

  it("moves only the latest of several following shares", () => {
    const list = [share("a", "make", { follow: true }), share("b", "boh", { follow: true })];
    assert.deepEqual(rooms(followTo(list, "drive").list), ["a@make", "b@drive"]);
    // A follower already there: nothing moves onto it.
    assert.deepEqual(rooms(followTo(list, "make").list), ["a@make", "b@boh"]);
  });

  it("ends every share of a capture together, and knows which captures are still used", () => {
    const list = [share("a", "make", { mode: "screen", captureId: "c1" }), share("b", "boh", { mode: "screen", captureId: "c1" }), share("c", "drive")];
    assert.deepEqual([...capturesInUse(list)], ["c1"]);
    assert.deepEqual(rooms(removeCapture(list, "c1")), ["c@drive"]);
  });

  it("drops shares whose station left the screen, and marks a start by room", () => {
    const list = [share("a", "make", { started: false }), share("b", "boh")];
    assert.deepEqual(rooms(keepRooms(list, new Set(["boh"]))), ["b@boh"]);
    assert.equal(markStarted(list, "make")[0].started, true);
  });
});
