import type { Announcement } from "@/types/announcement.types";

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
