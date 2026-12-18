import { locales } from "@/lib/i18n/config";

/**
 * The button an announcement can carry (courses use it to open the course).
 *
 * `action_url` is either an app path without the locale (`/dashboard/courses/12`)
 * or an absolute https address. Nothing else is ever opened, so a hostile or
 * broken value (`javascript:`, `//evil.example`, `http:`) never becomes a link.
 */

export const ACTION_LABEL_MAX = 60;
export const ACTION_URL_MAX = 500;

/** An app path (`/x`, not `//x`) or an https address with a host. */
export function isValidActionUrl(value: string): boolean {
  if (value.length === 0 || value.length > ACTION_URL_MAX) return false;
  if (value.startsWith("/")) return !value.startsWith("//") && !value.includes("\\");
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.host !== "" && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** What is wrong with the pair of composer fields, or null when both are fine (both empty is fine). */
export function actionProblem(label: string, url: string): "pair" | "url" | null {
  const hasLabel = label.trim() !== "";
  const hasUrl = url.trim() !== "";
  if (hasLabel !== hasUrl) return "pair";
  if (hasUrl && !isValidActionUrl(url.trim())) return "url";
  return null;
}

export interface ActionTarget {
  /** Where to go: an app route (with the locale) or an external https address. */
  href: string;
  external: boolean;
}

/**
 * Where the button goes for this reader's locale. Paths already carrying a locale are left alone.
 * An invalid address (anything `isValidActionUrl` refuses) has no target.
 */
export function actionTarget(url: string, locale: string): ActionTarget | null {
  if (!isValidActionUrl(url)) return null;
  if (!url.startsWith("/")) return { href: url, external: true };
  const hasLocale = locales.some((l) => url === `/${l}` || url.startsWith(`/${l}/`));
  return { href: hasLocale ? url : `/${locale}${url}`, external: false };
}
