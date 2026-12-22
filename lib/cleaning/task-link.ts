/* ────────────────────────────────────────────────────────────────────────── */
/*  Task reference link (17 Dec 2026)                                         */
/*                                                                            */
/*  An optional URL on a cleaning task — an SOP page, a how-to video. It ends */
/*  up in an `href`, so the rules are security rules, not polish:             */
/*   - only `http://` and `https://` (a `javascript:` value would run in the  */
/*     manager's session);                                                    */
/*   - at most 2048 characters;                                               */
/*   - `sop.example.com` (no scheme) is refused — the server answers 422 on   */
/*     `link` for it, so the form says so first.                              */
/*                                                                            */
/*  The server enforces the same rules, but anything that feeds an `href`     */
/*  must still go through `safeTaskHref` — an old row or a stray value never  */
/*  becomes a live link. Pure logic, no React.                                */
/* ────────────────────────────────────────────────────────────────────────── */

export const TASK_LINK_MAX = 2048;

export type TaskLinkCheck = "ok" | "scheme" | "too_long" | "invalid";

/** The raw form value → what is sent: trimmed, or `null` for "no link". */
export function normalizeLinkInput(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  return value === "" ? null : value;
}

function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * Whether a typed value may be sent. Empty is fine (the link is optional).
 * `scheme` = it is not an http(s) address — covers `sop.example.com`,
 * `javascript:…`, `ftp://…`; `invalid` = it claims http(s) but is not a URL.
 */
export function validateTaskLink(raw: string | null | undefined): TaskLinkCheck {
  const value = normalizeLinkInput(raw);
  if (value === null) return "ok";
  if (value.length > TASK_LINK_MAX) return "too_long";
  if (!/^https?:\/\//i.test(value)) return "scheme";
  return parseHttpUrl(value) ? "ok" : "invalid";
}

/**
 * The ONLY value allowed to feed an `href`: the link as given when it is a
 * well-formed http(s) URL, otherwise `null` (nothing is drawn, never a dead or
 * dangerous link). The original string is returned — not `URL.href` — so what
 * the user typed is what opens.
 */
export function safeTaskHref(value: string | null | undefined): string | null {
  const v = normalizeLinkInput(value);
  if (v === null || v.length > TASK_LINK_MAX) return null;
  return parseHttpUrl(v) ? v : null;
}

/** The site a link goes to (`sop.example.com`) — shown so nobody opens a blind link. */
export function linkHost(href: string): string {
  const url = parseHttpUrl(href);
  return url ? url.hostname.replace(/^www\./i, "") : "";
}
