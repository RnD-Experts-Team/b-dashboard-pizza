"use client";

import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { V1Card } from "@/components/dashboard-v1/v1-card";
import { V1Empty } from "@/components/dashboard-v1/v1-ui";
import { GoerReviewDialog } from "@/components/goer-review/goer-review-dialog";
import {
  fmtReviewDate,
  fmtScore,
  GOER_BAD,
  GOER_GOOD,
  GoerCategoryLine,
  GoerChange,
  GoerColumn,
  GoerLine,
  GoerTrend,
  ratingTone,
} from "@/components/goer-review/goer-review-parts";
import type { GoerQuestion, GoerReviewInsights } from "@/types/goer-review.types";

/* ──────────────────────────────────────────────────────────────────────────
 *  V1GoerReviewCard — the store's latest GOER review up to the picked date
 *  (reviews come weeks apart): the score, the categories to focus on, and
 *  what went down, keeps failing and went up since the review before. It opens
 *  the store's whole review history.
 * ────────────────────────────────────────────────────────────────────────── */

const TITLE = "GOER Review";
const CARD_HEIGHT = 320;
/** Rows per column; the dialog has them all. */
const ROWS = 4;

function daysAgo(days: number): string {
  if (days === 0) return "today";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

function movement(q: GoerQuestion): string {
  return q.total_points > 0 && q.previous_points !== null
    ? `${q.previous_points}/${q.previous_total_points} → ${q.points}/${q.total_points} pts`
    : `${q.previous_answer} → ${q.answer}`;
}

function failing(q: GoerQuestion): string {
  const lost = q.total_points > 0 ? `${q.points}/${q.total_points} pts` : q.answer;
  return q.failed_in_a_row > 1 ? `${lost} · ${q.failed_in_a_row} reviews in a row` : lost;
}

function Questions({ questions, detail, empty }: { questions: GoerQuestion[]; detail: (q: GoerQuestion) => string; empty: string }) {
  if (questions.length === 0) return <p className="py-2 text-[11px] text-muted-foreground">{empty}</p>;
  return questions
    .slice(0, ROWS)
    .map((q) => (
      <GoerLine key={`${q.section}|${q.question}`} question={q.question} detail={detail(q)} autoFail={q.is_auto_fail} />
    ));
}

export function V1GoerReviewCard({ store, data }: { store: string; data: GoerReviewInsights | null | undefined }) {
  const [open, setOpen] = useState(false);
  // Not sent at all: a Data service that does not have reviews yet.
  if (data === undefined) return null;
  if (data === null) {
    return (
      <V1Card
        title={TITLE}
        category="quality"
        period="D"
        showPeriodBadge={false}
        span={4}
        height={96}
        headerNote="See all reviews"
        onExpand={() => setOpen(true)}
      >
        <V1Empty icon={ClipboardCheck}>No GOER review for this store up to this date.</V1Empty>
        {open && <GoerReviewDialog store={store} title={TITLE} onClose={() => setOpen(false)} />}
      </V1Card>
    );
  }

  const { review, previous } = data;
  const autoFails = [...data.went_down, ...data.still_failing, ...data.not_compared].filter((q) => q.is_auto_fail).length;

  return (
    <V1Card
      title={TITLE}
      category="quality"
      period="D"
      showPeriodBadge={false}
      span={4}
      height={CARD_HEIGHT}
      headerNote={`Latest review: ${fmtReviewDate(review.review_date)}, ${daysAgo(review.days_ago)} · See all ${data.history.length} reviews`}
      onExpand={() => setOpen(true)}
      className="max-lg:!h-auto"
    >
      <div className="grid h-full gap-1.5 md:grid-cols-2 lg:grid-cols-5">
        <GoerColumn title="Score">
          <div className="space-y-2 py-1">
            <p className={cn("font-heading text-3xl font-bold leading-none tabular-nums", ratingTone(review.rating))}>
              {fmtScore(review.score)} <span className="text-sm">{review.rating}</span>
            </p>
            {autoFails > 0 && (
              <p className={cn("text-[11px] font-semibold", GOER_BAD)}>
                {autoFails} auto {autoFails === 1 ? "fail" : "fails"}
              </p>
            )}
            <p className="text-[11px]">
              <span className="text-base font-bold tabular-nums">{fmtScore(review.points_score)}</span> without auto fails
            </p>
            {previous && (
              <p className="text-[11px] text-muted-foreground">
                {fmtScore(previous.points_score)} on {fmtReviewDate(previous.review_date)}{" "}
                <GoerChange value={review.points_score - previous.points_score} />
              </p>
            )}
            <GoerTrend history={data.history} />
          </div>
        </GoerColumn>

        <GoerColumn title="Focus on">
          {data.categories
            .filter((c) => c.points_lost > 0)
            .map((c) => (
              <GoerCategoryLine
                key={c.name}
                name={c.name}
                score={c.score}
                change={c.change}
                detail={`${c.points_lost} points lost`}
              />
            ))}
        </GoerColumn>

        {previous ? (
          <>
            <GoerColumn title="Went down" count={data.went_down.length} tone={GOER_BAD}>
              <Questions questions={data.went_down} detail={movement} empty="Nothing went down." />
            </GoerColumn>
            <GoerColumn title="Still failing" count={data.still_failing.length} tone="text-amber-600 dark:text-amber-400">
              <Questions questions={data.still_failing} detail={failing} empty="Nothing keeps failing." />
            </GoerColumn>
            <GoerColumn title="Went up" count={data.went_up.length} tone={GOER_GOOD}>
              <Questions questions={data.went_up} detail={movement} empty="Nothing went up." />
            </GoerColumn>
          </>
        ) : (
          <GoerColumn title="Lost points" count={data.not_compared.length} tone={GOER_BAD} className="lg:col-span-3">
            <Questions questions={data.not_compared} detail={failing} empty="No points lost." />
          </GoerColumn>
        )}
      </div>
      {open && <GoerReviewDialog store={store} title={TITLE} initial={data} onClose={() => setOpen(false)} />}
    </V1Card>
  );
}
