import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeAnnouncement, normalizeAuthor, normalizeComment, normalizeReport } from "./normalize";
import { getAnnouncementNotificationHref } from "@/lib/notifications/notification-routing";
import type { Notification } from "@/types/notification.types";

describe("normalizeAuthor", () => {
  it("keeps { id, name } and drops everything else", () => {
    assert.deepEqual(normalizeAuthor({ id: "9", name: " Dana ", email: "d@x" }), { id: 9, name: "Dana" });
  });

  it("is null for a post nobody wrote, or a broken value", () => {
    assert.equal(normalizeAuthor(null), null);
    assert.equal(normalizeAuthor(undefined), null);
    assert.equal(normalizeAuthor({ id: 0, name: "X" }), null);
    assert.equal(normalizeAuthor({ id: 9, name: "  " }), null);
  });

  it("is read on an announcement and on a report's announcement", () => {
    assert.deepEqual(normalizeAnnouncement({ id: 1, author: { id: 9, name: "Dana" } }).author, { id: 9, name: "Dana" });
    assert.equal(normalizeAnnouncement({ id: 1 }).author, null);
    assert.deepEqual(normalizeReport({ announcement: { id: 1, author: { id: 9, name: "Dana" } } }).announcement.author, {
      id: 9,
      name: "Dana",
    });
  });
});

describe("normalizeComment (replies)", () => {
  it("reads parent_id and replies_count", () => {
    const reply = normalizeComment({ id: 91, parent_id: "88", replies_count: 0 });
    assert.equal(reply.parent_id, 88);
    assert.equal(reply.replies_count, 0);

    const top = normalizeComment({ id: 88, parent_id: null, replies_count: 3 });
    assert.equal(top.parent_id, null);
    assert.equal(top.replies_count, 3);
  });

  it("treats a missing count as no replies", () => {
    assert.equal(normalizeComment({ id: 1 }).replies_count, 0);
    assert.equal(normalizeComment({ id: 1, replies_count: -2 }).replies_count, 0);
  });
});

describe("getAnnouncementNotificationHref", () => {
  const notification = (data: Record<string, unknown>) =>
    ({ id: "n1", type: "announcement.comment.reply", title: "", body: "", data }) as unknown as Notification;

  it("opens the parent comment and then the reply", () => {
    assert.equal(
      getAnnouncementNotificationHref("en", notification({ announcement_id: 5, comment_id: 91, parent_id: 88 })),
      "/en/dashboard/announcements?announcement=5&comment=88&reply=91",
    );
  });

  it("a top-level comment keeps the plain comment link", () => {
    assert.equal(
      getAnnouncementNotificationHref("en", notification({ announcement_id: 5, comment_id: 88, parent_id: null })),
      "/en/dashboard/announcements?announcement=5&comment=88",
    );
  });

  it("ignores a broken parent id", () => {
    assert.equal(
      getAnnouncementNotificationHref("en", notification({ announcement_id: 5, comment_id: 91, parent_id: "x" })),
      "/en/dashboard/announcements?announcement=5&comment=91",
    );
  });

  // `announcement.comment.new`: the bell to the post's author. The bell sends numbers, a browser push
  // sends every value as a string, and "" for a missing parent.
  it("author bell: a comment on the post opens that comment", () => {
    assert.equal(
      getAnnouncementNotificationHref(
        "en",
        notification({ announcement_id: 5, comment_id: 91, parent_id: null, commented_by: { id: 9, name: "Dana" } }),
      ),
      "/en/dashboard/announcements?announcement=5&comment=91",
    );
  });

  it("author bell: a reply opens its parent's replies first, then the reply", () => {
    assert.equal(
      getAnnouncementNotificationHref("ar", notification({ announcement_id: 5, comment_id: 91, parent_id: 88 })),
      "/ar/dashboard/announcements?announcement=5&comment=88&reply=91",
    );
  });

  it("push data (all strings, empty parent) routes like the bell's", () => {
    assert.equal(
      getAnnouncementNotificationHref("en", notification({ announcement_id: "5", comment_id: "91", parent_id: "" })),
      "/en/dashboard/announcements?announcement=5&comment=91",
    );
    assert.equal(
      getAnnouncementNotificationHref("en", notification({ announcement_id: "5", comment_id: "91", parent_id: "88" })),
      "/en/dashboard/announcements?announcement=5&comment=88&reply=91",
    );
  });

  it("a post id that is not a plain number never reaches the address", () => {
    assert.equal(
      getAnnouncementNotificationHref("en", notification({ announcement_id: "5/../x", comment_id: "91" })),
      "/en/dashboard/announcements",
    );
  });
});
