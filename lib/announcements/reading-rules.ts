import type { Announcement } from "@/types/announcement.types";

/**
 * The auth rule that says "this person may write announcements". pizzasys decides it (a super
 * admin always passes): never test a role or permission NAME in the code. Whoever passes is
 * `exempt` below, and never OWES an answer to a required question (`questionNeedsAnswer`).
 */
export const WRITE_ANNOUNCEMENTS_ROUTE = {
  service: "Notifications",
  method: "POST",
  path: "/announcements",
} as const;

/**
 * Whether the forced popup's reading rules ("Got it" waits for the vote, the
 * video, the scroll, the required files and 10 seconds) apply to a post.
 * Off for:
 *  - the admin's preview;
 *  - people who may write announcements (`exempt`);
 *  - targeted posts (a course / meeting assigned to these people): the button
 *    opens the course itself, so "Got it" and the button work at once. Decided
 *    here on the client, whatever the post's `require_reading` says;
 *  - posts whose author switched `settings.require_reading` off.
 */
export function readingRulesApply(
  item: Pick<Announcement, "targeted" | "settings">,
  { preview, exempt }: { preview: boolean; exempt: boolean },
): boolean {
  if (preview || exempt || item.targeted) return false;
  return item.settings?.require_reading !== false;
}
