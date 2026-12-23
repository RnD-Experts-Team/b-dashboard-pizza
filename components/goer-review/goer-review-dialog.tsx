"use client";

import { useState } from "react";
import { WbrDetailDialog } from "@/components/dspr/wbr-detail-dialog";
import { V1_NUM, V1_TBL, V1_TD, V1_TH } from "@/components/dashboard-v1/v1-ui";
import { cn } from "@/lib/utils";
import type { GoerQuestion, GoerReviewInsights } from "@/types/goer-review.types";
import {
  AutoFailBadge,
  categoryTone,
  fmtReviewDate,
  fmtScore,
  GOER_BAD,
  GoerChange,
  ratingTone,
} from "./goer-review-parts";

/* ──────────────────────────────────────────────────────────────────────────
 *  One store's latest review in full: the categories, then every question
 *  that went down, keeps failing or went up, with the auditor's comments.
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
        <p className="text-[11px] text-muted-foreground">
          {q.section}
          {q.category && q.category !== q.section ? ` · ${q.category}` : ""}
        </p>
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

function QuestionList({ questions, empty, showStreak = true }: { questions: GoerQuestion[]; empty: string; showStreak?: boolean }) {
  if (questions.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y">
      {questions.map((q) => (
        <QuestionRow key={`${q.section}|${q.question}`} q={q} showStreak={showStreak} />
      ))}
    </ul>
  );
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

function HistoryTable({ data }: { data: GoerReviewInsights }) {
  return (
    <table className={cn(V1_TBL, "text-[12.5px]")}>
      <thead>
        <tr>
          <th className={V1_TH}>Date</th>
          <th className={V1_TH}>Rating</th>
          <th className={cn(V1_TH, V1_NUM)}>Official score</th>
          <th className={cn(V1_TH, V1_NUM)}>Without auto fails</th>
        </tr>
      </thead>
      <tbody>
        {data.history.map((r) => (
          <tr key={r.report_number}>
            <td className={V1_TD}>{fmtReviewDate(r.review_date)}</td>
            <td className={cn(V1_TD, "font-semibold", ratingTone(r.rating))}>{r.rating}</td>
            <td className={cn(V1_TD, V1_NUM)}>{fmtScore(r.score)}</td>
            <td className={cn(V1_TD, V1_NUM)}>{fmtScore(r.points_score)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type TabKey = "categories" | "down" | "still" | "up" | "new" | "history";

function GoerReviewDetail({ data }: { data: GoerReviewInsights }) {
  const { review, previous } = data;
  const [tab, setTab] = useState<TabKey>("categories");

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
    { key: "history", label: "Past reviews", count: data.history.length },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[12.5px]">
        <p>
          <span className={cn("font-heading text-2xl font-bold tabular-nums", ratingTone(review.rating))}>
            {fmtScore(review.score)}
          </span>{" "}
          <span className={cn("font-semibold", ratingTone(review.rating))}>{review.rating}</span>
        </p>
        <p>
          <span className="font-semibold tabular-nums">{fmtScore(review.points_score)}</span> without auto fails (
          {review.points} of {review.total_points} points)
        </p>
        {previous && (
          <p>
            Before, {fmtReviewDate(previous.review_date)}:{" "}
            <span className="font-semibold tabular-nums">{fmtScore(previous.score)}</span> {previous.rating},{" "}
            <span className="tabular-nums">{fmtScore(previous.points_score)}</span> without auto fails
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

      <div className="h-[52vh] overflow-auto">
        {tab === "categories" && <CategoryTable data={data} />}
        {tab === "down" && <QuestionList questions={data.went_down} empty="Nothing went down since the last review." />}
        {tab === "still" && <QuestionList questions={data.still_failing} empty="Nothing keeps failing." />}
        {tab === "up" && <QuestionList questions={data.went_up} empty="Nothing went up since the last review." showStreak={false} />}
        {tab === "new" && <QuestionList questions={data.not_compared} empty="" />}
        {tab === "history" && <HistoryTable data={data} />}
      </div>
    </div>
  );
}

export function GoerReviewDialog({
  open,
  onOpenChange,
  title,
  data,
  message,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  data: GoerReviewInsights | null;
  /** Shown while there is no data (loading, or why it could not be loaded). */
  message?: string;
}) {
  return (
    <WbrDetailDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      badgeText={data ? fmtReviewDate(data.review.review_date) : undefined}
      className="sm:max-w-5xl"
    >
      {data ? (
        <GoerReviewDetail data={data} />
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">{message}</p>
      )}
    </WbrDetailDialog>
  );
}

