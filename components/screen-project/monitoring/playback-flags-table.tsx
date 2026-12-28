"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Play, RefreshCw } from "lucide-react";
import { Pager, ReportTable, SectionError, TD, usePaged } from "@/components/maintenance-tickets/analytics/analytics-sections";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { screenUsageService } from "@/lib/api/services/screen-usage.service";
import { usePlaybackFlags, type PlaybackFlagsParams } from "@/lib/hooks/use-playback-flags";
import { formatDuration } from "@/lib/screen-usage/format";
import type { PlaybackFlag } from "@/lib/screen-usage/types";

/**
 * Suspected playback (lib/screen-usage/playback.ts): talking stretches that ran a minute or
 * more with almost no gaps, as a song or a recording next to the mic does and a person
 * speaking does not. Each row has a short clip of the manager's mic, to listen and decide.
 * A flag changes no counted time. Hidden for anyone ScreensPizza refuses, and on a backend
 * that does not have the flags yet.
 */

const PAGE_SIZE = 10;
const PERMILLE_PER_PERCENT = 10;
const MUTED = "text-muted-foreground";

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

type ClipState = { status: "idle" | "loading" | "failed" } | { status: "ready"; url: string };

/** Fetches the clip with the token on the first click (an <audio src> cannot send it), then plays it. */
function ClipPlayer({ flag }: { flag: PlaybackFlag }) {
  const t = useTranslations("screenMonitoring.playback");
  const [clip, setClip] = useState<ClipState>({ status: "idle" });
  const url = useRef<string | null>(null);

  // The blob URL lives as long as the row.
  useEffect(
    () => () => {
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  if (!flag.has_clip || !flag.store) return <span className={cn("text-xs", MUTED)}>{t("noClip")}</span>;
  if (clip.status === "ready") {
    // eslint-disable-next-line jsx-a11y/media-has-caption -- a few seconds of a manager's mic: there is nothing to caption
    return <audio controls autoPlay src={clip.url} className="h-8 w-56" aria-label={t("clipAria", { name: flag.user_name ?? "" })} />;
  }

  const load = async () => {
    setClip({ status: "loading" });
    try {
      const blob = await screenUsageService.getPlaybackClip(flag.id, flag.store as string);
      url.current = URL.createObjectURL(blob);
      setClip({ status: "ready", url: url.current });
    } catch {
      setClip({ status: "failed" });
    }
  };

  return (
    <Button variant="outline" size="sm" className="h-7 gap-1.5 px-2" onClick={() => void load()} disabled={clip.status === "loading"}>
      {clip.status === "loading" ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Play className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {clip.status === "failed" ? t("clipFailed") : t("listen")}
    </Button>
  );
}

export function PlaybackFlagsTable({ params }: { params: PlaybackFlagsParams | null }) {
  const t = useTranslations("screenMonitoring.playback");
  const tm = useTranslations("screenMonitoring");
  const { access, data, isLoading, failed, refetch } = usePlaybackFlags(params);
  const flags = data?.flags ?? [];
  const paged = usePaged(flags, flags.length, PAGE_SIZE);

  if (access !== "allowed") return null;

  return (
    <ReportTable
      id="playback-flags"
      title={t("title")}
      count={flags.length}
      unit={t("unit")}
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          {data?.clip_days ? t("hint", { days: data.clip_days }) : t("hintNoDays")}
          <Button variant="ghost" size="sm" className="h-6 px-2" onClick={refetch} disabled={isLoading}>
            <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} aria-hidden="true" />
            <span className="sr-only">{tm("refresh")}</span>
          </Button>
        </span>
      }
    >
      {failed && <SectionError message={t("loadError")} />}
      {flags.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted-foreground">{isLoading ? "…" : t("empty")}</p>
      ) : (
        <>
          <table className="w-full text-sm [&_td]:whitespace-nowrap">
            <thead className="border-b bg-muted/40 text-start text-xs text-muted-foreground">
              <tr>
                {(["when", "manager", "store", "station", "length", "quiet", "clip"] as const).map((column) => (
                  <th key={column} scope="col" className="px-4 py-2 text-start font-medium">
                    {t(`columns.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {paged.rows.map((f) => (
                <tr key={f.id} className="hover:bg-muted/30">
                  <td className={cn(TD, "tabular-nums text-xs")}>{when(f.started_at)}</td>
                  <td className={cn(TD, "font-medium")}>{f.user_name ?? `#${f.user_id}`}</td>
                  <td className={cn(TD, MUTED)}>{f.store ?? "—"}</td>
                  <td className={TD}>{f.station ?? t("talkAll")}</td>
                  <td className={cn(TD, "tabular-nums")}>{formatDuration(f.seconds)}</td>
                  <td className={cn(TD, "tabular-nums text-xs")}>{Math.round(f.quiet_permille / PERMILLE_PER_PERCENT)}%</td>
                  <td className={TD}>
                    <ClipPlayer flag={f} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={paged.setPage} />
        </>
      )}
    </ReportTable>
  );
}
