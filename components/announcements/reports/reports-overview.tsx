"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, ChevronRight, Heart, MessageCircle, ScanEye } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { announcementReportsService } from "@/lib/api/services/announcement-reports.service";
import { parseAnnouncementError, type AnnouncementError } from "@/lib/announcements/errors";
import type { ReportsOverview as Overview } from "@/types/announcement.types";
import { AnnouncementErrorAlert } from "../shared/announcement-error-alert";

/**
 * The admin view's summary of every announcement: how many are live,
 * scheduled, ended or off; the engagement totals; and the top five posts,
 * each linking to its report. It loads on its own: an admin without the
 * reports rule (403) simply doesn't see it, any other failure offers Retry.
 */
export function ReportsOverview() {
  const t = useTranslations("announcements.reports.overview");
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  const [data, setData] = useState<Overview | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "hidden">("loading");
  const [error, setError] = useState<AnnouncementError | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setStatus("loading");
    setError(null);
    try {
      setData(await announcementReportsService.getOverview({}, signal));
      setStatus("ready");
    } catch (err) {
      const parsed = parseAnnouncementError(err);
      if (parsed.kind === "cancelled") return;
      if (parsed.kind === "forbidden" || parsed.kind === "notFound") {
        setStatus("hidden");
        return;
      }
      setError(parsed);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (status === "hidden") return null;

  if (status === "error") {
    return <AnnouncementErrorAlert error={error} title={t("loadError")} onRetry={() => void load()} compact />;
  }

  if (status === "loading" || !data) {
    return (
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" aria-hidden>
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
    );
  }

  const counts = [
    { key: "live", value: data.announcements.live },
    { key: "scheduled", value: data.announcements.scheduled },
    { key: "ended", value: data.announcements.ended },
    { key: "inactive", value: data.announcements.inactive },
  ] as const;
  const engagement = [
    { key: "views", value: data.engagement.views },
    { key: "likes", value: data.engagement.likes },
    { key: "comments", value: data.engagement.comments },
    { key: "pollVoters", value: data.engagement.poll_voters },
    { key: "questionAnswers", value: data.engagement.question_answers },
    { key: "mentions", value: data.engagement.mentions },
  ] as const;

  return (
    <section aria-label={t("label")} className="grid min-w-0 gap-3 lg:grid-cols-2">
      <div className="min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-4">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <BarChart3 className="size-4" aria-hidden />
          {t("title", { count: data.announcements.total })}
        </p>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {counts.map(({ key, value }) => (
            <div key={key} className="min-w-0 rounded-lg bg-muted/50 p-2">
              <dt className="truncate text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                {t(`counts.${key}`)}
              </dt>
              <dd className="font-heading text-lg font-semibold tabular-nums">{number.format(value)}</dd>
            </div>
          ))}
        </dl>
        <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {engagement.map(({ key, value }) => (
            <div key={key} className="flex items-baseline gap-1">
              <dt>{t(`engagement.${key}`)}</dt>
              <dd className="font-semibold text-foreground tabular-nums">{number.format(value)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="min-w-0 rounded-xl border bg-card p-3 sm:p-4">
        <p className="mb-2 text-sm font-medium">{t("top")}</p>
        {data.top_announcements.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{t("noTop")}</p>
        ) : (
          <ol className="divide-y">
            {data.top_announcements.map((post, index) => (
              <li key={post.id}>
                <Link
                  href={`/${locale}/dashboard/announcements/reports/${post.id}`}
                  className="group flex min-w-0 items-center gap-2 rounded-md py-1.5 outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm" title={post.title}>
                    {post.title}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-[11px] tabular-nums text-muted-foreground">
                    <span className="inline-flex items-center gap-0.5" title={t("engagement.views")}>
                      <ScanEye className="size-3" aria-hidden />
                      {number.format(post.views_count)}
                    </span>
                    <span className="hidden items-center gap-0.5 min-[380px]:inline-flex" title={t("engagement.likes")}>
                      <Heart className="size-3" aria-hidden />
                      {number.format(post.likes_count)}
                    </span>
                    <span className="hidden items-center gap-0.5 min-[380px]:inline-flex" title={t("engagement.comments")}>
                      <MessageCircle className="size-3" aria-hidden />
                      {number.format(post.comments_count)}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
