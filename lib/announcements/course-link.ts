import { locales } from "@/lib/i18n/config";

/**
 * Linking a public course to a post. There is no field for it: the post's
 * existing button carries it (`action_label` + `action_url`), so a linked
 * course is just a button whose address is `/dashboard/courses/{id}`.
 */

/** What the button says when a course is linked (stored text, the same for every reader). */
export const COURSE_LINK_LABEL = "Open course";

/** The button address for a course (an app path without the locale, like every other app link). */
export function courseActionUrl(courseId: number): string {
  return `/dashboard/courses/${courseId}`;
}

/**
 * The course a button address opens, or null when it is not a course link. An
 * address that already carries a locale (`/en/dashboard/courses/7`) counts too;
 * a longer path (`/dashboard/courses/7/lessons/2`) or an id that is not a plain
 * positive number does not.
 */
export function courseIdFromActionUrl(url: string | null | undefined): number | null {
  if (!url) return null;
  let path = url.trim();
  const locale = locales.find((l) => path.startsWith(`/${l}/`));
  if (locale) path = path.slice(locale.length + 1);
  const match = /^\/dashboard\/courses\/([1-9]\d{0,9})\/?$/.exec(path);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) ? id : null;
}
