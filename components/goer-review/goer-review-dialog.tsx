"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { WbrDetailDialog } from "@/components/dspr/wbr-detail-dialog";
import { V1_NUM, V1_TBL, V1_TD, V1_TH } from "@/components/dashboard-v1/v1-ui";
import { businessReportsService } from "@/lib/api/services/business-reports.service";
import { cn } from "@/lib/utils";
import type { GoerQuestion, GoerReviewInsights } from "@/types/goer-review.types";
import {
  AutoFailBadge,
  categoryCell,
  categoryTone,
  fmtReviewDate,
  fmtScore,
  GOER_BAD,
  GoerChange,
  GoerPastReviewLine,
  ratingTone,
} from "./goer-review-parts";

/* ──────────────────────────────────────────────────────────────────────────
 *  A store's GOER reviews: every one it ever had is listed beside the one
 *  being read. That one shows its categories, then every question that went
 *  down, keeps failing or went up (with the auditor's comments), and how the
 *  categories moved over all the reviews.
 * ────────────────────────────────────────────────────────────────────────── */

function pointsOf(points: number, total: number, answer: string): string {
  return total > 0 ? `${points}/${total} pts` : answer;
}

function QuestionRow({ q, showStreak }: { q: GoerQuestion; showStreak: boolean }) {
  const now = pointsOf(q.points, q.total_points, q.answer);
  const before =
    q.previous_answer === null
      ? null
      : pointsOf(q.previous_points ?? 0, q.previous_total_points ?? 0, q.previous_answer);
  return (
    <li className="grid gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[1fr_190px]">
      <div className="min-w-0 space-y-1">
        {q.section !== q.category && <p className="text-[11px] text-muted-foreground">{q.section}</p>}
        <p className="text-[13px] font-medium leading-snug">{q.question}</p>
        {q.comments.map((c, i) => (
          <p
            key={i}
            className={cn(
              "border-s-2 ps-2 text-[12px]",
              c.kind === "note" ? "border-amber-500/60" : "border-border text-muted-foreground",
            )}
          >
            {c.comment}
          </p>
        ))}
      </div>
      <div className="space-y-1 text-[12px] tabular-nums sm:text-end">
        <p>
          {before !== null && <span className="text-muted-foreground">{before} → </span>}
          <span className="font-semibold">{now}</span>
        </p>
        <p className="text-muted-foreground">{q.answer}</p>
        {showStreak && q.failed_in_a_row > 1 && (
          <p className={cn("font-semibold", GOER_BAD)}>Failed {q.failed_in_a_row} reviews in a row</p>
        )}
        {q.is_auto_fail && <AutoFailBadge />}
      </div>
    </li>
  );
}

/** The questions under their category, the category with the worst one first. */
function QuestionList({ questions, empty, showStreak = true }: { questions: GoerQuestion[]; empty: string; showStreak?: boolean }) {
  const groups = useMemo(() => {
    const byCategory = new Map<string, GoerQuestion[]>();
    for (const q of questions) {
      const name = q.category ?? q.section;
      byCategory.set(name, [...(byCategory.get(name) ?? []), q]);
    }
    return [...byCategory];
  }, [questions]);

  if (questions.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>;
  return groups.map(([name, own]) => (
    <section key={name} className="pb-3">
      <h4 className="sticky top-0 z-[1] flex items-baseline justify-between gap-2 rounded bg-muted px-2.5 py-1.5 text-[12px] font-semibold">
        {name}
        <span className="font-normal tabular-nums text-muted-foreground">
          {own.length} question{own.length === 1 ? "" : "s"}
        </span>
      </h4>
      <ul className="divide-y px-2.5">
        {own.map((q) => (
          <QuestionRow key={`${q.section}|${q.question}`} q={q} showStreak={showStreak} />
        ))}
      </ul>
    </section>
  ));
}

function CategoryTable({ data }: { data: GoerReviewInsights }) {
  return (
    <table className={cn(V1_TBL, "text-[12.5px]")}>
      <thead>
        <tr>
          <th className={V1_TH}>Category</th>
          <th className={cn(V1_TH, V1_NUM)}>Now</th>
          <th className={cn(V1_TH, V1_NUM)}>Before</th>
          <th className={cn(V1_TH, V1_NUM)}>Change</th>
          <th className={cn(V1_TH, V1_NUM)}>Points lost</th>
          <th className={cn(V1_TH, V1_NUM)}>Questions failed</th>
          <th className={cn(V1_TH, V1_NUM)}>Auto fails</th>
        </tr>
      </thead>
      <tbody>
        {data.categories.map((c) => (
          <tr key={c.name}>
            <td className={cn(V1_TD, "font-medium")}>{c.name}</td>
            <td className={cn(V1_TD, V1_NUM, "font-semibold", categoryTone(c.score))}>{fmtScore(c.score)}</td>
            <td className={cn(V1_TD, V1_NUM)}>{fmtScore(c.previous_score)}</td>
            <td className={cn(V1_TD, V1_NUM)}>{c.change === null ? "—" : <GoerChange value={c.change} />}</td>
            <td className={cn(V1_TD, V1_NUM)}>
              {c.points_lost} of {c.total_points}
            </td>
            <td className={cn(V1_TD, V1_NUM)}>{c.failing}</td>
            <td className={cn(V1_TD, V1_NUM, c.auto_fails > 0 && cn("font-semibold", GOER_BAD))}>{c.auto_fails}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The categories against every review that has them, newest first. The older
 * forms have other categories: their reviews show when one of them is open.
 */
function OverTimeTable({ data, onPick }: { data: GoerReviewInsights; onPick: (reportNumber: number) => void }) {
  const names = data.categories.map((c) => c.name);
  const reviews = data.history.filter(
    (r) => r.categories.length === names.length && r.categories.every((c) => names.includes(c.name)),
  );
  const others = data.history.length - reviews.length;
  const label = cn(V1_TD, "sticky start-0 z-[1] bg-background font-medium");
  return (
    <>
      <table className={cn(V1_TBL, "w-auto text-[12.5px]")}>
        <thead>
          <tr>
            <th className={cn(V1_TH, "sticky start-0 z-[2] bg-background")}>Newest first</th>
            {reviews.map((r) => (
              <th key={r.report_number} className={cn(V1_TH, "px-1 text-center")}>
                <button
                  type="button"
                  onClick={() => onPick(r.report_number)}
                  aria-current={r.report_number === data.review.report_number}
                  className={cn(
                    "rounded px-1.5 py-1 normal-case hover:bg-muted hover:text-foreground",
                    r.report_number === data.review.report_number && "bg-primary text-primary-foreground",
                  )}
                >
                  {fmtReviewDate(r.review_date)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={label}>Official score</td>
            {reviews.map((r) => (
              <td key={r.report_number} className={cn(V1_TD, "text-center font-semibold tabular-nums", ratingTone(r.rating))}>
                {fmtScore(r.score)}
              </td>
            ))}
          </tr>
          <tr>
            <td className={label}>Without auto fails</td>
            {reviews.map((r) => (
              <td key={r.report_number} className={cn(V1_TD, "text-center font-semibold tabular-nums")}>
                {fmtScore(r.points_score)}
              </td>
            ))}
          </tr>
          <tr>
            <td className={cn(label, "border-b-2")}>Auto fails</td>
            {reviews.map((r) => (
              <td
                key={r.report_number}
                className={cn(V1_TD, "border-b-2 text-center tabular-nums", r.auto_fails > 0 && cn("font-semibold", GOER_BAD))}
              >
                {r.auto_fails}
              </td>
            ))}
          </tr>
          {names.map((name) => (
            <tr key={name}>
              <td className={label}>{name}</td>
              {reviews.map((r) => {
                const score = r.categories.find((c) => c.name === name)?.score ?? null;
                return (
                  <td key={r.report_number} className={cn(V1_TD, "border border-background text-center tabular-nums", categoryCell(score))}>
                    {fmtScore(score)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {others > 0 && (
        <p className="pt-3 text-[12px] text-muted-foreground">
          {others} more review{others === 1 ? " is" : "s are"} on another form with other categories. Open one of them from the
          list to see its categories over time.
        </p>
      )}
    </>
  );
}

type TabKey = "categories" | "down" | "still" | "up" | "new" | "time";

function GoerReviewDetail({ data, onPick }: { data: GoerReviewInsights; onPick: (reportNumber: number) => void }) {
  const { review, previous } = data;
  const [picked, setTab] = useState<TabKey>("categories");

  // Without an earlier review on the form nothing went up or down: one list of what lost points.
  const compared: Array<{ key: TabKey; label: string; count?: number }> = previous
    ? [
        { key: "down", label: "Went down", count: data.went_down.length },
        { key: "still", label: "Still failing", count: data.still_failing.length },
        { key: "up", label: "Went up", count: data.went_up.length },
      ]
    : [];
  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: "categories", label: "Categories" },
    ...compared,
    ...(data.not_compared.length > 0
      ? [{ key: "new" as const, label: previous ? "Failing, not scored last time" : "Lost points", count: data.not_compared.length }]
      : []),
    { key: "time", label: "Over time" },
  ];
  // The tab stays when another review is opened, unless that one does not have it.
  const tab = tabs.some((t) => t.key === picked) ? picked : "categories";

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[12.5px]">
        <p className="text-sm font-semibold">{fmtReviewDate(review.review_date)}</p>
        <p>
          <span className={cn("font-heading text-2xl font-bold tabular-nums", ratingTone(review.rating))}>
            {fmtScore(review.score)}
          </span>{" "}
          <span className={cn("font-semibold", ratingTone(review.rating))}>{review.rating}</span>
        </p>
        <p>
          {review.auto_fails > 0 && (
            <>
              <span className="font-semibold tabular-nums">{fmtScore(review.points_score)}</span> without auto fails,{" "}
            </>
          )}
          <span className="tabular-nums">
            {review.points} of {review.total_points} points
          </span>
        </p>
        {previous && (
          <p>
            Before, {fmtReviewDate(previous.review_date)}:{" "}
            <span className="font-semibold tabular-nums">{fmtScore(previous.score)}</span> {previous.rating}
            {previous.auto_fails > 0 && (
              <>
                , <span className="tabular-nums">{fmtScore(previous.points_score)}</span> without auto fails
              </>
            )}
          </p>
        )}
        <p className="text-muted-foreground">
          {review.form_name} · {review.auditor}
        </p>
      </div>
      {!previous && (
        <p className="text-[12.5px] text-muted-foreground">
          This is the store&apos;s first review on this form, so there is nothing to compare it with yet.
        </p>
      )}
      {review.notes && <p className="border-s-2 border-amber-500/60 ps-2 text-[12.5px]">{review.notes}</p>}

      <div className="flex gap-1 overflow-x-auto border-b pb-2" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "whitespace-nowrap rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors",
              tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {t.label}
            {t.count !== undefined && <span className="ms-1.5 tabular-nums opacity-80">{t.count}</span>}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-auto max-lg:min-h-[45vh]">
        {tab === "categories" && <CategoryTable data={data} />}
        {tab === "down" && <QuestionList questions={data.went_down} empty="Nothing went down since the last review." />}
        {tab === "still" && <QuestionList questions={data.still_failing} empty="Nothing keeps failing." />}
        {tab === "up" && <QuestionList questions={data.went_up} empty="Nothing went up since the last review." showStreak={false} />}
        {tab === "new" && <QuestionList questions={data.not_compared} empty="" />}
        {tab === "time" && <OverTimeTable data={data} onPick={onPick} />}
      </div>
    </div>
  );
}

/** Every review of the store, newest first, under the form it was made on. */
function ReviewList({
  history,
  current,
  onPick,
}: {
  history: GoerReviewInsights["history"];
  current: number;
  onPick: (reportNumber: number) => void;
}) {
  // An old review opened from elsewhere is far down the list.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <nav aria-label="All reviews" className="flex shrink-0 flex-col max-lg:max-h-44 lg:w-64 lg:border-e lg:pe-3">
      <p className="pb-1 text-[12px] font-semibold">
        All reviews <span className="font-normal tabular-nums text-muted-foreground">{history.length}, newest first</span>
      </p>
      <p className="border-b pb-1.5 text-[11px] text-muted-foreground">Score without auto fails, and its change</p>
      <ul ref={list} className="min-h-0 flex-1 overflow-y-auto pe-1">
        {history.map((r, i) => (
          <li key={r.report_number}>
            {r.form_name !== history[i - 1]?.form_name && (
              <p className="px-2 pb-1 pt-2.5 text-[11px] font-semibold text-muted-foreground">{r.form_name}</p>
            )}
            <button
              type="button"
              aria-current={r.report_number === current}
              onClick={() => onPick(r.report_number)}
              className={cn(
                "block w-full rounded-md border border-transparent px-2 py-1.5 text-start transition-colors hover:bg-muted",
                r.report_number === current && "border-primary bg-primary/10",
              )}
            >
              <GoerPastReviewLine review={r} />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Opens on `initial` when the review is already loaded, else on `reportNumber`, else on the store's latest. */
export function GoerReviewDialog({
  store,
  title,
  initial = null,
  reportNumber = null,
  onClose,
}: {
  store: string;
  title: string;
  initial?: GoerReviewInsights | null;
  reportNumber?: number | null;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(initial?.review.report_number ?? reportNumber);
  const [loaded, setLoaded] = useState<GoerReviewInsights[]>(initial ? [initial] : []);
  /** The review on screen: it stays there while the next one loads. */
  const [shown, setShown] = useState<GoerReviewInsights | null>(initial);
  const [problem, setProblem] = useState<string | null>(null);

  const ready = picked === null ? undefined : loaded.find((d) => d.review.report_number === picked);
  if (ready && ready !== shown) setShown(ready);
  const waiting = !ready;

  useEffect(() => {
    if (!waiting) return;
    const controller = new AbortController();
    businessReportsService
      .getGoerReview(store, picked, controller.signal)
      .then((data) => {
        if (!data) return setProblem("No GOER review for this store yet.");
        setLoaded((all) => [...all, data]);
        setPicked(data.review.report_number);
      })
      .catch(() => {
        if (!controller.signal.aborted) setProblem("Couldn't load this review. Close this and try again.");
      });
    return () => controller.abort();
  }, [store, picked, waiting]);

  const pick = (next: number) => {
    setProblem(null);
    setPicked(next);
  };

  return (
    <WbrDetailDialog open onOpenChange={(o) => !o && onClose()} title={title} className="sm:max-w-6xl">
      {shown ? (
        <div className="flex flex-col gap-4 lg:h-[74vh] lg:flex-row">
          <ReviewList history={shown.history} current={picked ?? shown.review.report_number} onPick={pick} />
          {problem ? (
            <p className="flex-1 py-10 text-center text-sm text-muted-foreground">{problem}</p>
          ) : (
            <div className={cn("flex min-h-0 min-w-0 flex-1 transition-opacity", waiting && "opacity-50")} aria-busy={waiting}>
              <GoerReviewDetail data={shown} onPick={pick} />
            </div>
          )}
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">{problem ?? "Loading…"}</p>
      )}
    </WbrDetailDialog>
  );
}
