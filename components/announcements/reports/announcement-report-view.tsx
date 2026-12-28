"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  BarChart3,
  CircleHelp,
  FileQuestion,
  Image as ImageIcon,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Vote,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useLocaleDir } from "@/lib/hooks/use-locale-dir";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchableSelect, type SearchableSelectOption } from "@/components/shared/searchable-select";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth/auth.store";
import { announcementReportsService } from "@/lib/api/services/announcement-reports.service";
import {
  describeAnnouncementError,
  makeClientError,
  parseAnnouncementError,
  type AnnouncementError,
} from "@/lib/announcements/errors";
import type {
  AnnouncementReport,
  ReportFilters,
  ReportListKey,
  ReportPage,
  ReportRowByList,
} from "@/types/announcement.types";
import { MentionText } from "../mentions/mention-text";
import { AnnouncementErrorAlert } from "../shared/announcement-error-alert";
import { ReportTable, type ReportColumn } from "./report-table";

type ListState<K extends ReportListKey> = {
  page: ReportPage<ReportRowByList[K]>;
  loading: boolean;
  error: AnnouncementError | null;
};
type Lists = { [K in ReportListKey]?: ListState<K> };

const ALL_STORES = "all";
const ALL_OPTIONS = "all";

function listsFrom(report: AnnouncementReport): Lists {
  const make = <K extends ReportListKey>(page: ReportPage<ReportRowByList[K]>): ListState<K> => ({
    page,
    loading: false,
    error: null,
  });
  const lists: Lists = {
    viewers: make<"viewers">(report.viewers),
    unseen: make<"unseen">(report.unseen),
    likers: make<"likers">(report.likers),
    comments: make<"comments">(report.comments),
  };
  if (report.poll) {
    lists.voters = make<"voters">(report.poll.voters);
    lists.not_voted = make<"not_voted">(report.poll.not_voted);
  }
  if (report.question) {
    lists.answers = make<"answers">(report.question.answers);
    lists.not_answered = make<"not_answered">(report.question.not_answered);
  }
  return lists;
}

/** "12 Dec 2026, 14:05", or "—". */
function useDateTime() {
  const locale = useLocale();
  return useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    return (value: string | null | undefined) => {
      if (!value) return "—";
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? "—" : format.format(d);
    };
  }, [locale]);
}

/** Name, with the email under it on phones (the email column is hidden there). */
function PersonCell({ name, email }: { name: string; email: string | null }) {
  return (
    <div className="min-w-0">
      <p className="truncate font-medium" title={name}>
        {name || "—"}
      </p>
      {email && (
        <p className="truncate text-xs text-muted-foreground sm:hidden" title={email}>
          {email}
        </p>
      )}
    </div>
  );
}

function EmailCell({ email }: { email: string | null }) {
  return (
    <span className="block max-w-64 truncate text-muted-foreground" title={email ?? undefined}>
      {email || "—"}
    </span>
  );
}

/**
 * A page block that fades and rises into place, each one a little after the
 * one above it. Blocks that only exist once the report has loaded (the poll,
 * the tables) arrive the same way when it does. Reduced motion: a plain fade.
 */
function Reveal({ order, className, children }: { order: number; className?: string; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0.15 : 0.3, ease: "easeOut", delay: reduceMotion ? 0 : order * 0.05 }}
      className={cn("min-w-0", className)}
    >
      {children}
    </motion.div>
  );
}

function StatTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-3">
      <p className="truncate text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {label}
      </p>
      <p
        key={typeof value === "string" ? value : undefined}
        className="mt-1 truncate font-heading text-xl font-semibold tabular-nums animate-in fade-in-0 duration-300 motion-reduce:animate-none"
      >
        {value}
      </p>
    </div>
  );
}

function StateCard({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-4 py-16 text-center">
      <span className="text-muted-foreground">{icon}</span>
      <div className="space-y-1">
        <p className="font-medium">{title}</p>
        <p className="max-w-md text-sm text-muted-foreground">{text}</p>
      </div>
      {action}
    </div>
  );
}

/**
 * One announcement's report for admins: who saw it (and who didn't), who
 * liked it, the comments, and the poll's results, voters and non-voters.
 * One call loads everything; each table then pages on its own, always with the
 * same date and store filters, and downloads its full list as CSV.
 */
export function AnnouncementReportView({ id }: { id: number }) {
  const t = useTranslations("announcements.reports");
  const tAll = useTranslations("announcements");
  const locale = useLocale();
  const dir = useLocaleDir();
  const reduceMotion = useReducedMotion();
  const number = new Intl.NumberFormat(locale);
  const dateTime = useDateTime();
  const stores = useAuthStore((s) => s.overviewStores);

  const [filters, setFilters] = useState<ReportFilters>({});
  const [draft, setDraft] = useState({ from: "", to: "", store: ALL_STORES });
  const [report, setReport] = useState<AnnouncementReport | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<AnnouncementError | null>(null);
  const [lists, setLists] = useState<Lists>({});
  const [tab, setTab] = useState<ReportListKey>("viewers");
  const [voterOption, setVoterOption] = useState<number | null>(null);
  const [downloading, setDownloading] = useState<ReportListKey | null>(null);

  const reportRequest = useRef(0);
  /** The latest request per table; ids come from one counter, so they never repeat. */
  const listRequest = useRef<Partial<Record<ReportListKey, number>>>({});
  const requestSeq = useRef(0);

  const load = useCallback(
    async (applied: ReportFilters, signal?: AbortSignal) => {
      const request = ++reportRequest.current;
      // Any table page still on its way belongs to the old filters: drop it.
      listRequest.current = {};
      if (id <= 0) {
        // A malformed link: say "not found" without asking the server.
        setError(makeClientError("notFound", t("notFoundTitle")));
        setStatus("error");
        return;
      }
      setStatus("loading");
      setError(null);
      try {
        const next = await announcementReportsService.getReport(id, applied, signal);
        if (request !== reportRequest.current) return;
        setReport(next);
        setLists(listsFrom(next));
        setVoterOption(null);
        setStatus("ready");
      } catch (err) {
        const parsed = parseAnnouncementError(err, t("loadError"));
        if (parsed.kind === "cancelled" || request !== reportRequest.current) return;
        setError(parsed);
        setStatus("error");
      }
    },
    [id, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(filters, controller.signal);
    return () => controller.abort();
  }, [load, filters]);

  /** Another page (or another option) of one list: only that table changes. */
  const loadList = useCallback(
    async <K extends ReportListKey>(list: K, page: number, optionId: number | null = voterOption) => {
      const request = ++requestSeq.current;
      listRequest.current[list] = request;
      setLists((current) => {
        const entry = current[list];
        return entry ? { ...current, [list]: { ...entry, loading: true, error: null } } : current;
      });
      try {
        const next = await announcementReportsService.getReportList(id, list, page, filters, { optionId });
        if (listRequest.current[list] !== request) return;
        setLists((current) => ({ ...current, [list]: { page: next, loading: false, error: null } }));
      } catch (err) {
        if (listRequest.current[list] !== request) return;
        const parsed = parseAnnouncementError(err, t("loadError"));
        setLists((current) => {
          const entry = current[list];
          return entry ? { ...current, [list]: { ...entry, loading: false, error: parsed } } : current;
        });
      }
    },
    [id, filters, voterOption, t],
  );

  const download = async (list: ReportListKey) => {
    setDownloading(list);
    try {
      await announcementReportsService.downloadCsv(id, list, filters, {
        optionId: list === "voters" ? voterOption : null,
      });
    } catch (err) {
      const parsed = parseAnnouncementError(err, t("downloadError"));
      if (parsed.kind !== "cancelled") toast.error(describeAnnouncementError(parsed, tAll));
    } finally {
      setDownloading(null);
    }
  };

  /* ── Filters ─────────────────────────────────────────────────────────── */
  const rangeInvalid = !!draft.from && !!draft.to && draft.from > draft.to;
  const draftFilters: ReportFilters = {
    ...(draft.from ? { from: draft.from } : {}),
    ...(draft.to ? { to: draft.to } : {}),
    ...(draft.store !== ALL_STORES ? { store_id: draft.store } : {}),
  };
  const filtersChanged = JSON.stringify(draftFilters) !== JSON.stringify(filters);
  const anyFilter = Object.keys(filters).length > 0;
  // "All stores" first, then the stores by name; the number is a hint, so typing it finds the store.
  const storeOptions = useMemo<SearchableSelectOption[]>(
    () => [
      { value: ALL_STORES, label: t("filters.allStores") },
      ...(stores ?? [])
        .filter((s) => s.isActive !== false && s.id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => ({ value: s.id, label: s.name, hint: s.storeId ?? undefined })),
    ],
    [stores, t],
  );
  const voterOptions = useMemo<SearchableSelectOption[]>(
    () => [
      { value: ALL_OPTIONS, label: t("poll.allOptions") },
      ...(report?.poll?.options ?? []).map((o) => ({ value: String(o.id), label: o.label })),
    ],
    [report?.poll?.options, t],
  );

  const apply = () => {
    if (rangeInvalid) return;
    setFilters(draftFilters);
  };
  const clear = () => {
    setDraft({ from: "", to: "", store: ALL_STORES });
    setFilters({});
  };

  /* ── Columns ─────────────────────────────────────────────────────────── */
  const columns = useMemo(() => {
    const name: ReportColumn<{ name: string; email: string | null }> = {
      key: "name",
      header: t("columns.name"),
      cell: (row) => <PersonCell name={row.name} email={row.email} />,
      className: "max-w-48 sm:max-w-56",
    };
    const email: ReportColumn<{ email: string | null }> = {
      key: "email",
      header: t("columns.email"),
      cell: (row) => <EmailCell email={row.email} />,
      hideOnMobile: true,
    };
    const when = <T,>(key: string, header: string, read: (row: T) => string | null): ReportColumn<T> => ({
      key,
      header,
      cell: (row) => <span className="whitespace-nowrap text-muted-foreground tabular-nums">{dateTime(read(row))}</span>,
      className: "w-px",
    });
    return {
      viewers: [name, email, when<ReportRowByList["viewers"]>("seen", t("columns.seenAt"), (r) => r.seen_at)] as ReportColumn<ReportRowByList["viewers"]>[],
      unseen: [name, email] as ReportColumn<ReportRowByList["unseen"]>[],
      likers: [name, email, when<ReportRowByList["likers"]>("liked", t("columns.likedAt"), (r) => r.liked_at)] as ReportColumn<ReportRowByList["likers"]>[],
      comments: [
        {
          key: "author",
          header: t("columns.name"),
          cell: (row) => <PersonCell name={row.user?.name ?? ""} email={null} />,
          className: "max-w-40",
        },
        {
          key: "comment",
          header: t("columns.comment"),
          cell: (row) => (
            <div className="min-w-48 space-y-1">
              {row.body && (
                <p className="line-clamp-3 break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
                  <MentionText text={row.body} mentions={row.mentions} />
                </p>
              )}
              {row.media_url && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <ImageIcon className="size-3" aria-hidden />
                  {row.media_type === "gif" ? "GIF" : t("columns.image")}
                </span>
              )}
            </div>
          ),
        },
        {
          key: "likes",
          header: t("columns.likes"),
          cell: (row) => <span className="tabular-nums">{number.format(row.likes_count)}</span>,
          className: "w-px text-end",
          hideOnMobile: true,
        },
        when<ReportRowByList["comments"]>("date", t("columns.date"), (r) => r.created_at),
      ] as ReportColumn<ReportRowByList["comments"]>[],
      voters: [
        name,
        email,
        {
          key: "choice",
          header: t("columns.choice"),
          cell: (row) => (
            <span className="line-clamp-2 break-words [overflow-wrap:anywhere]">{row.option_label ?? "—"}</span>
          ),
          className: "min-w-28",
        },
        when<ReportRowByList["voters"]>("voted", t("columns.votedAt"), (r) => r.voted_at),
      ] as ReportColumn<ReportRowByList["voters"]>[],
      not_voted: [name, email] as ReportColumn<ReportRowByList["not_voted"]>[],
      answers: [
        name,
        email,
        {
          key: "answer",
          header: t("columns.answer"),
          // The whole answer, not a clipped line: reading it is what this list is for.
          cell: (row) => (
            <p className="min-w-56 break-words whitespace-pre-wrap [overflow-wrap:anywhere]">{row.answer || "—"}</p>
          ),
          className: "min-w-56",
        },
        when<ReportRowByList["answers"]>("answered", t("columns.answeredAt"), (r) => r.answered_at),
      ] as ReportColumn<ReportRowByList["answers"]>[],
      not_answered: [name, email] as ReportColumn<ReportRowByList["not_answered"]>[],
    } satisfies { [K in ReportListKey]: ReportColumn<ReportRowByList[K]>[] };
  }, [t, dateTime, number]);

  /* ── States ──────────────────────────────────────────────────────────── */
  const back = (
    <Button asChild variant="ghost" size="sm" className="-ms-2 gap-1.5 text-muted-foreground">
      <Link href={`/${locale}/dashboard/announcements?view=admin`}>
        <ArrowLeft className="rtl:-scale-x-100" aria-hidden />
        {t("back")}
      </Link>
    </Button>
  );

  if (status === "error" && !report) {
    return (
      <div className="space-y-6">
        {back}
        {error?.kind === "forbidden" ? (
          <StateCard icon={<Lock className="size-8" />} title={t("forbiddenTitle")} text={t("forbiddenText")} />
        ) : error?.kind === "notFound" ? (
          <StateCard icon={<FileQuestion className="size-8" />} title={t("notFoundTitle")} text={t("notFoundText")} />
        ) : (
          <AnnouncementErrorAlert error={error} title={t("loadError")} onRetry={() => void load(filters)} />
        )}
      </div>
    );
  }

  const listKeys: ReportListKey[] = [
    "viewers",
    "unseen",
    "likers",
    "comments",
    ...(report?.poll ? (["voters", "not_voted"] as const) : []),
    ...(report?.question ? (["answers", "not_answered"] as const) : []),
  ];
  const activeTab = listKeys.includes(tab) ? tab : "viewers";

  return (
    <div className="space-y-6">
      <Reveal order={0} className="space-y-2">
        {back}
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            <BarChart3 className="size-3.5" aria-hidden />
            {t("eyebrow")}
          </p>
          {report ? (
            <h1 className="font-heading text-2xl font-bold tracking-tight break-words [overflow-wrap:anywhere] animate-in fade-in-0 duration-300 motion-reduce:animate-none">
              {report.announcement.title || t("untitled")}
            </h1>
          ) : (
            <Skeleton className="h-8 w-2/3" />
          )}
          {report && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                  report.announcement.is_active
                    ? "border-emerald-500/25 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : "border-border bg-muted text-muted-foreground",
                )}
              >
                {report.announcement.is_active ? t("active") : t("inactive")}
              </span>
              <span>{t("posted", { date: dateTime(report.announcement.created_at) })}</span>
              {report.announcement.author && (
                <span>{t("postedBy", { name: report.announcement.author.name })}</span>
              )}
            </p>
          )}
        </div>
      </Reveal>

      {/* Filters: the same ones go with every call, so the numbers always match. */}
      <Reveal order={1}>
      <section aria-label={t("filters.label")} className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <SlidersHorizontal className="size-4" aria-hidden />
          {t("filters.label")}
        </p>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="report-from" className="text-xs text-muted-foreground">
              {t("filters.from")}
            </Label>
            <Input
              id="report-from"
              type="date"
              value={draft.from}
              max={draft.to || undefined}
              onChange={(event) => setDraft((d) => ({ ...d, from: event.target.value }))}
              aria-invalid={rangeInvalid || undefined}
            />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="report-to" className="text-xs text-muted-foreground">
              {t("filters.to")}
            </Label>
            <Input
              id="report-to"
              type="date"
              value={draft.to}
              min={draft.from || undefined}
              onChange={(event) => setDraft((d) => ({ ...d, to: event.target.value }))}
              aria-invalid={rangeInvalid || undefined}
            />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="report-store" className="text-xs text-muted-foreground">
              {t("filters.store")}
            </Label>
            <SearchableSelect
              id="report-store"
              options={storeOptions}
              value={draft.store}
              onChange={(store) => setDraft((d) => ({ ...d, store }))}
              searchPlaceholder={t("filters.searchStore")}
              emptyText={t("filters.noStore")}
            />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
            <Button type="button" className="flex-1 lg:flex-none" disabled={!filtersChanged || rangeInvalid || status === "loading"} onClick={apply}>
              {t("filters.apply")}
            </Button>
            {(anyFilter || filtersChanged) && (
              <Button type="button" variant="ghost" className="gap-1.5" onClick={clear} disabled={status === "loading"}>
                <RotateCcw aria-hidden />
                {t("filters.clear")}
              </Button>
            )}
          </div>
        </div>
        {rangeInvalid && (
          <p role="alert" className="text-xs text-destructive">
            {t("filters.rangeInvalid")}
          </p>
        )}
        {status === "error" && report && (
          <AnnouncementErrorAlert error={error} onRetry={() => void load(filters)} compact />
        )}
      </section>
      </Reveal>

      {/* Summary */}
      <Reveal order={2}>
      <section
        aria-label={t("summary.label")}
        aria-busy={status === "loading" || undefined}
        className={cn(
          "@container/summary transition-opacity duration-200 motion-reduce:transition-none",
          status === "loading" && report && "opacity-60",
        )}
      >
        {report ? (
          <div
            className={cn(
              "grid grid-cols-2 gap-2 @lg/summary:grid-cols-4 animate-in fade-in-0 duration-300 motion-reduce:animate-none",
              report.question ? "@5xl/summary:grid-cols-9" : "@5xl/summary:grid-cols-8",
            )}
          >
            <StatTile label={t("summary.audience")} value={number.format(report.summary.audience_count)} />
            <StatTile label={t("summary.views")} value={number.format(report.summary.views_count)} />
            <StatTile
              label={t("summary.viewRate")}
              value={`${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(report.summary.view_rate)}%`}
            />
            <StatTile label={t("summary.likes")} value={number.format(report.summary.likes_count)} />
            <StatTile label={t("summary.comments")} value={number.format(report.summary.comments_count)} />
            <StatTile label={t("summary.commenters")} value={number.format(report.summary.commenters_count)} />
            <StatTile label={t("summary.mentions")} value={number.format(report.summary.mentions_count)} />
            <StatTile label={t("summary.pollVoters")} value={number.format(report.summary.poll_voters)} />
            {report.question && (
              <StatTile
                label={t("summary.questionAnswers")}
                value={number.format(report.summary.question_answers)}
              />
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 @lg/summary:grid-cols-4 @5xl/summary:grid-cols-8">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-[4.25rem] rounded-lg" />
            ))}
          </div>
        )}
      </section>
      </Reveal>

      {/* Poll results */}
      {report?.poll && (
        <Reveal order={3}>
        <section
          aria-labelledby="report-poll"
          className={cn(
            "space-y-3 rounded-xl border bg-card p-3 sm:p-4 transition-opacity duration-200 motion-reduce:transition-none",
            status === "loading" && "opacity-60",
          )}
        >
          <div className="flex min-w-0 items-start gap-2">
            <Vote className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <h2 id="report-poll" className="font-heading text-base font-semibold break-words [overflow-wrap:anywhere]">
                {report.poll.question}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("poll.tally", {
                  voted: number.format(report.poll.total_voters),
                  notVoted: number.format(report.poll.not_voted_count),
                  audience: number.format(report.poll.audience_count),
                })}
                {report.poll.is_closed && ` · ${t("poll.closed")}`}
              </p>
            </div>
          </div>
          <ul className="space-y-2">
            {report.poll.options.map((option) => (
              <li key={option.id} className="min-w-0 space-y-1">
                <div className="flex min-w-0 items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">{option.label}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(option.percent)}%
                    </span>{" "}
                    ({number.format(option.votes_count)})
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  {/* Grows from 0 the first time, then slides to the new share when the filters change. */}
                  <motion.div
                    className="h-full rounded-full bg-primary"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, Math.max(0, option.percent))}%` }}
                    transition={{ duration: reduceMotion ? 0 : 0.7, ease: "easeOut" }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
        </Reveal>
      )}

      {/* The question: how many answered */}
      {report?.question && (
        <Reveal order={3}>
        <section
          aria-labelledby="report-question"
          className={cn(
            "space-y-3 rounded-xl border bg-card p-3 sm:p-4 transition-opacity duration-200 motion-reduce:transition-none",
            status === "loading" && "opacity-60",
          )}
        >
          <div className="flex min-w-0 items-start gap-2">
            <CircleHelp className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2
                id="report-question"
                className="font-heading text-base font-semibold break-words [overflow-wrap:anywhere]"
              >
                {report.question.text}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("question.tally", {
                  answered: number.format(report.question.answers_count),
                  notAnswered: number.format(report.question.not_answered_count),
                  audience: number.format(report.question.audience_count),
                })}
              </p>
            </div>
            <span className="shrink-0 rounded-full border bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {report.question.required ? t("question.required") : t("question.optional")}
            </span>
          </div>
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="text-muted-foreground">{t("question.rate")}</span>
              <span className="font-semibold tabular-nums">
                {new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(report.question.answer_rate)}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={t("question.rate")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.min(100, Math.max(0, report.question.answer_rate)))}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <motion.div
                className="h-full rounded-full bg-primary"
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, Math.max(0, report.question.answer_rate))}%` }}
                transition={{ duration: reduceMotion ? 0 : 0.7, ease: "easeOut" }}
              />
            </div>
          </div>
        </section>
        </Reveal>
      )}

      {/* Lists */}
      {report && (
        <Reveal order={4}>
        <Tabs dir={dir} value={activeTab} onValueChange={(value) => setTab(value as ReportListKey)} className="gap-4">
          <div className="-mx-1 overflow-x-auto px-1">
            <TabsList className="h-auto w-max flex-nowrap gap-1 p-1">
              {listKeys.map((key) => (
                <TabsTrigger key={key} value={key} className="gap-1.5">
                  {t(`lists.${key}`)}
                  <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">
                    {number.format(lists[key]?.page.meta.total ?? 0)}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {activeTab === "comments" && report.comments.top_commenters.length > 0 && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <span className="text-xs font-medium text-muted-foreground">{t("topCommenters")}</span>
              {report.comments.top_commenters.map((c) => (
                <span
                  key={String(c.user.id)}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-xs"
                >
                  <span className="truncate">{c.user.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">· {number.format(c.comments_count)}</span>
                </span>
              ))}
            </div>
          )}

          {listKeys.map((key) => {
            const entry = lists[key];
            if (!entry) return null;
            return (
              <TabsContent
                key={key}
                value={key}
                className="mt-0 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:duration-200 motion-reduce:animate-none"
              >
                <ReportTableFor
                  list={key}
                  entry={entry as ListState<typeof key>}
                  columns={columns[key] as ReportColumn<ReportRowByList[typeof key]>[]}
                  caption={t(`lists.${key}`)}
                  emptyText={t(`empty.${key}`)}
                  onPage={(page) => void loadList(key, page)}
                  onRetry={() => void loadList(key, entry.page.meta.current_page)}
                  onDownload={() => void download(key)}
                  downloading={downloading === key}
                  toolbar={
                    key === "voters" && report.poll ? (
                      <SearchableSelect
                        ariaLabel={t("poll.filterOption")}
                        options={voterOptions}
                        value={voterOption === null ? ALL_OPTIONS : String(voterOption)}
                        onChange={(value) => {
                          const option = value === ALL_OPTIONS ? null : Number(value);
                          if (option === voterOption) return;
                          setVoterOption(option);
                          void loadList("voters", 1, option);
                        }}
                        searchPlaceholder={t("poll.searchOption")}
                        emptyText={t("poll.noOption")}
                        className="h-8 w-full max-w-56 sm:w-56"
                      />
                    ) : undefined
                  }
                />
              </TabsContent>
            );
          })}
        </Tabs>
        </Reveal>
      )}
    </div>
  );
}

function ReportTableFor<K extends ReportListKey>({
  list,
  entry,
  columns,
  caption,
  emptyText,
  onPage,
  onRetry,
  onDownload,
  downloading,
  toolbar,
}: {
  list: K;
  entry: ListState<K>;
  columns: ReportColumn<ReportRowByList[K]>[];
  caption: string;
  emptyText: string;
  onPage: (page: number) => void;
  onRetry: () => void;
  onDownload: () => void;
  downloading: boolean;
  toolbar?: ReactNode;
}) {
  return (
    <ReportTable<ReportRowByList[K]>
      caption={caption}
      columns={columns}
      rows={entry.page.data}
      // A multiple-choice voter has one row per option they picked.
      rowKey={(row) => {
        const r = row as { id: number; option_id?: number | null };
        return `${list}-${r.id}-${r.option_id ?? ""}`;
      }}
      meta={entry.page.meta}
      loading={entry.loading}
      error={entry.error}
      onRetry={onRetry}
      onPage={onPage}
      onDownload={onDownload}
      downloading={downloading}
      emptyText={emptyText}
      toolbar={toolbar}
    />
  );
}
