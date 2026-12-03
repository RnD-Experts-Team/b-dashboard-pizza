"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import axios from "axios";
import { AlertCircle, AlertTriangle, Check, Copy, Link2, Loader2, MonitorSmartphone, RefreshCw } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useStationLinks } from "@/lib/hooks/use-station-links";
import type { StationDeviceInfo, StationLinkStatus } from "@/lib/api/services/screen-project.service";

/**
 * Station links (HQ only, docs/SCREEN-PROJECT.md §17), shown inside the Stations
 * dialog: every station opens from its own secret link, which binds to the first
 * device that opens it. HQ creates or replaces a link, copies it once, and can
 * let a new device take the station over.
 *
 * The section loads only while it is mounted (the dialog is open). Anyone who is
 * not HQ gets a 403 from ScreensPizza and sees nothing at all.
 *
 * The secret key is returned once, on create/replace. It lives in this
 * component's state only, to be copied, and is gone when the dialog closes: it
 * is never written to storage, the URL or a log.
 */

/** How long the "Copied" confirmation stays. */
const COPIED_MS = 2_000;

/** What a user agent says about its system and browser; the first needle found wins. */
const SYSTEMS: [needle: string, label: string][] = [
  ["Windows", "Windows"],
  ["Android", "Android"],
  ["iPhone", "iPhone"],
  ["iPad", "iPad"],
  ["CrOS", "ChromeOS"],
  ["Mac OS X", "Mac"],
  ["Linux", "Linux"],
];
const BROWSERS: [needle: string, label: string][] = [
  ["Edg/", "Edge"],
  ["OPR/", "Opera"],
  ["Firefox/", "Firefox"],
  ["Chrome/", "Chrome"],
  ["Safari/", "Safari"],
];

const labelIn = (table: [string, string][], ua: string) => table.find(([needle]) => ua.includes(needle))?.[1];

/** "Windows · Chrome · 1920×1080 · 203.0.113.7", from what the device reported. Empty when it reported nothing. */
function deviceSummary(info: StationDeviceInfo | null, words: { mobile: string; touch: string }): string {
  if (!info) return "";
  const ua = info.ua ?? "";
  const screen = info.screen_w && info.screen_h ? `${info.screen_w}×${info.screen_h}` : undefined;
  return [
    labelIn(SYSTEMS, ua),
    labelIn(BROWSERS, ua),
    screen,
    info.mobile ? words.mobile : undefined,
    !info.mobile && (info.touch ?? 0) > 0 ? words.touch : undefined,
    info.ip,
  ]
    .filter(Boolean)
    .join(" · ");
}

function dateTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "";
}

function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const message: unknown = err.response?.data?.error?.message ?? err.response?.data?.message;
    return typeof message === "string" ? message : "";
  }
  return "";
}

type LinkState = "none" | "waiting" | "bound";

function linkStateOf(link: StationLinkStatus): LinkState {
  if (!link.has_link) return "none";
  return link.device_bound_at ? "bound" : "waiting";
}

const STATE_TONE: Record<LinkState, string> = {
  none: "bg-muted text-muted-foreground",
  waiting: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  bound: "bg-teal-500/15 text-teal-700 dark:text-teal-400",
};

/** An action waiting for the person's yes: both break something the store relies on. */
interface Pending {
  kind: "replace" | "reset";
  link: StationLinkStatus;
}

export function StationLinksSection({ storeId }: { storeId: string }) {
  const t = useTranslations("screenProject.stationLinks");
  const locale = useLocale();
  const { access, links, isLoading, failed, errorDetail, refetch, createLink, resetDevice } = useStationLinks(storeId, true);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  /** The link just created, to copy. Memory only. */
  const [fresh, setFresh] = useState<{ stationId: number; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const urlInput = useRef<HTMLInputElement>(null);

  // Not HQ (or a backend without station links): nothing to show, and no message about it.
  if (access === "hidden") return null;

  const run = async (stationId: number, action: () => Promise<void>) => {
    setBusyId(stationId);
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(errorMessage(err) || t("actionError"));
    } finally {
      setBusyId(null);
    }
  };

  const create = (link: StationLinkStatus) =>
    run(link.id, async () => {
      setFresh(null);
      setCopied(false);
      const key = await createLink(link.id);
      setFresh({ stationId: link.id, url: `${window.location.origin}/${locale}/station/${encodeURIComponent(key)}` });
    });

  const reset = (link: StationLinkStatus) => run(link.id, () => resetDevice(link.id));

  const confirm = () => {
    if (!pending) return;
    const { kind, link } = pending;
    setPending(null);
    void (kind === "replace" ? create(link) : reset(link));
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      // No clipboard access (an insecure origin, a refused permission): select it so Ctrl+C works.
      urlInput.current?.select();
    }
  };

  const words = { mobile: t("device.mobile"), touch: t("device.touch") };

  return (
    <>
      <Separator />
      <section className="space-y-3" aria-labelledby="sp-station-links-title">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p id="sp-station-links-title" className="text-sm font-semibold">{t("title")}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t("hint")}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={refetch}
            disabled={isLoading}
            aria-label={t("refresh")}
          >
            <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} />
          </Button>
        </div>

        {access === "checking" && !failed && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        )}

        {failed && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{errorDetail || t("loadError")}</span>
              <Button variant="outline" size="sm" onClick={refetch}>{t("retry")}</Button>
            </AlertDescription>
          </Alert>
        )}

        {actionError && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        )}

        {access === "allowed" && links.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">{t("empty")}</p>
        )}

        {access === "allowed" && links.length > 0 && (
          <ul className="space-y-2">
            {links.map((link) => {
              const state = linkStateOf(link);
              const busy = busyId === link.id;
              const device = deviceSummary(link.device_info, words);
              const intruder = deviceSummary(link.last_rejected_info, words);
              const justMade = fresh?.stationId === link.id ? fresh : null;
              return (
                <li key={link.id} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{link.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{link.room_name}</p>
                    </div>
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", STATE_TONE[state])}>
                      {t(`status.${state}`)}
                    </span>
                  </div>

                  {state !== "none" && (
                    <dl className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                      {link.device_bound_at && (
                        <div className="flex gap-1.5">
                          <dt className="shrink-0">{t("boundSince")}</dt>
                          <dd className="text-foreground tabular-nums">{dateTime(link.device_bound_at)}</dd>
                        </div>
                      )}
                      <div className="flex gap-1.5">
                        <dt className="shrink-0">{t("lastSeen")}</dt>
                        <dd className="text-foreground tabular-nums">{dateTime(link.last_seen_at) || t("never")}</dd>
                      </div>
                      {device && (
                        <div className="flex gap-1.5">
                          <dt className="sr-only">{t("deviceLabel")}</dt>
                          <dd className={cn("flex min-w-0 items-center gap-1.5", link.device_info?.mobile && "text-amber-700 dark:text-amber-400")}>
                            <MonitorSmartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="break-words">{device}</span>
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}

                  {link.rejected_joins > 0 && (
                    <p className="mt-2 flex gap-1.5 rounded-md border border-red-500/30 bg-red-500/5 px-2 py-1.5 text-xs text-red-700 dark:text-red-400">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 break-words">
                        {t("rejected", { count: link.rejected_joins })}
                        {link.last_rejected_at && <> {t("rejectedLast", { at: dateTime(link.last_rejected_at) })}</>}
                        {intruder && <> {t("rejectedDevice", { device: intruder })}</>}
                      </span>
                    </p>
                  )}

                  {justMade && (
                    <div className="mt-2 space-y-1.5 rounded-md border border-teal-600/30 bg-teal-500/5 p-2">
                      <div className="flex items-center gap-2">
                        <Input
                          ref={urlInput}
                          readOnly
                          value={justMade.url}
                          onFocus={(e) => e.currentTarget.select()}
                          aria-label={t("linkFor", { name: link.name })}
                          className="h-8 font-mono text-xs"
                          dir="ltr"
                        />
                        <Button size="sm" className="shrink-0 gap-1.5" onClick={() => void copy(justMade.url)}>
                          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                          {copied ? t("copied") : t("copy")}
                        </Button>
                      </div>
                      <p className="text-[11px] leading-snug text-muted-foreground" role="status">{t("shownOnce")}</p>
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      disabled={busy}
                      onClick={() => (link.has_link ? setPending({ kind: "replace", link }) : void create(link))}
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                      {link.has_link ? t("replace") : t("create")}
                    </Button>
                    {state === "bound" && (
                      <Button variant="ghost" size="sm" disabled={busy} onClick={() => setPending({ kind: "reset", link })}>
                        {t("allowNewDevice")}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending ? t(`confirm.${pending.kind}.title`, { name: pending.link.name }) : ""}</AlertDialogTitle>
            <AlertDialogDescription>{pending ? t(`confirm.${pending.kind}.body`) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirm}>{pending ? t(`confirm.${pending.kind}.action`) : ""}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
