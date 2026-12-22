"use client";

import { useTranslations } from "next-intl";
import { ExternalLink, Link2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { linkHost, safeTaskHref } from "@/lib/cleaning/task-link";

/*
 * The task's reference link (SOP page, how-to video) as it is drawn on screen.
 * Both pieces go through `safeTaskHref` — a value that is not a well-formed
 * http(s) URL draws NOTHING (never a dead or dangerous link) — and always open
 * with `target="_blank" rel="noopener noreferrer"`: without `noopener` the opened
 * page can reach back through `window.opener` and navigate this tab.
 * React escapes the text and the attribute; nothing here uses innerHTML.
 */

interface ButtonProps {
  link: string | null | undefined;
  className?: string;
  /** For a button inside a clickable row, so opening the link does not also open the row. */
  stopPropagation?: boolean;
  /** Draw a small "Guide" chip (icon + word) instead of a bare icon, so a manager
   *  can tell what the icon is without hovering. The icon-only form stays for
   *  tight spots (Manager Hub rows). */
  labeled?: boolean;
}

/**
 * The 🔗 that opens the task's reference link (SOP, how-to video) in a new tab.
 * Hidden when there is no usable link. The tooltip says what it is, that it
 * opens a new tab, and where it goes (the host).
 */
export function TaskLinkButton({
  link,
  className,
  stopPropagation = false,
  labeled = false,
}: ButtonProps) {
  const t = useTranslations("cleaningChart.due");
  const href = safeTaskHref(link);
  if (!href) return null;
  const label = t("openLinkHost", { host: linkHost(href) });
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={label}
      aria-label={label}
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
        labeled
          ? "h-6 gap-1 rounded-full border px-2 text-[11px] font-medium hover:bg-muted"
          : "h-6 w-6 rounded-md hover:bg-muted",
        className
      )}
    >
      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
      {labeled && <span>{t("linkLabel")}</span>}
    </a>
  );
}

interface TextProps {
  link: string | null | undefined;
  className?: string;
}

/** The link written out (left-to-right even in Arabic, long URLs wrap) — for detail panels. */
export function TaskLinkText({ link, className }: TextProps) {
  const href = safeTaskHref(link);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      dir="ltr"
      className={cn(
        "inline-flex max-w-full items-start gap-1.5 break-all text-start text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
        className
      )}
    >
      <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{href}</span>
    </a>
  );
}

/**
 * The link as a CARD for the task panels: what it is ("How-to guide"), where it
 * goes (the host, big) and that it opens a new tab, with the full address small
 * underneath. The whole card is the anchor. Same safety rules as the rest:
 * `safeTaskHref` or nothing, `noopener noreferrer`, left-to-right address.
 */
export function TaskLinkCard({ link, className }: TextProps) {
  const t = useTranslations("cleaningChart.taskDetail");
  const href = safeTaskHref(link);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "group flex items-center gap-3 rounded-xl border bg-card p-3.5 transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
        className
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Link2 className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{t("guideTitle")}</span>
        <span dir="ltr" className="block truncate text-start text-xs text-muted-foreground" title={href}>
          {linkHost(href)}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground group-hover:text-foreground">
        {t("guideOpen")}
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </a>
  );
}
