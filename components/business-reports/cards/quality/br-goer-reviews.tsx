"use client";

import { useEffect, useMemo, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { V1Card } from "@/components/dashboard-v1/v1-card";
import { V1Empty } from "@/components/dashboard-v1/v1-ui";
import { PagedTable, type PagedColumn } from "@/components/business-reports/paged-table";
import { useReport } from "@/components/business-reports/report-context";
import { ReportDialog, type ReportTab } from "@/components/business-reports/report-dialog";
import { fmtNum } from "@/components/business-reports/report-format";
import { GoerReviewDialog } from "@/components/goer-review/goer-review-dialog";
import {
  categoryTone,
  fmtReviewDate,
  fmtScore,
  GOER_BAD,
  GOER_GOOD,
  GoerCategoryLine,
  GoerChange,
  GoerColumn,
  GoerLine,
  ratingTone,
} from "@/components/goer-review/goer-review-parts";
import { businessReportsService } from "@/lib/api/services/business-reports.service";
import type {
  GoerCategorySummary,
  GoerQuestionSummary,
  GoerReviewInsights,
  GoerReviewsSection,
  GoerStoreRow,
} from "@/types/goer-review.types";

/* ──────────────────────────────────────────────────────────────────────────
 *  GOER Reviews — each store's latest review in the range, compared with its
 *  review before that: what the stores fail most, what went down, what went
 *  up, and the categories to focus on. A store's row opens its full review.
 * ────────────────────────────────────────────────────────────────────────── */

const CARD_HEIGHT = 320;
/** Rows per column; the dialog has them all. */
const ROWS = 4;
const DASH = "—";

const stores = (n: number): string => `${fmtNum(n)} store${n === 1 ? "" : "s"}`;
/** Stores that got worse on it, less the ones that got better. */
const netDown = (q: GoerQuestionSummary): number => q.went_down - q.went_up;

const ROW_KEYS = {
  store: (r: GoerStoreRow) => r.store,
  question: (q: GoerQuestionSummary) => `${q.section}|${q.question}`,
};
const questionSearch = (q: GoerQuestionSummary) => `${q.question} ${q.section} ${q.category ?? ""}`;

const CATEGORY_COLUMNS: PagedColumn<GoerCategorySummary>[] = [
  { key: "name", header: "Category", sortValue: (c) => c.name, render: (c) => <span className="font-medium">{c.name}</span> },
  {
    key: "score",
    header: "Score",
    numeric: true,
    sortValue: (c) => c.score,
    render: (c) => <span className={cn("font-semibold", categoryTone(c.score))}>{fmtScore(c.score)}</span>,
  },
  {
    key: "change",
    header: "Since last review",
    numeric: true,
    sortValue: (c) => c.change,
    render: (c) => (c.change === null ? DASH : <GoerChange value={c.change} />),
  },
  { key: "lost", header: "Points lost", numeric: true, sortValue: (c) => c.points_lost, render: (c) => fmtNum(c.points_lost) },
  { key: "down", header: "Stores down", numeric: true, sortValue: (c) => c.stores_down, render: (c) => fmtNum(c.stores_down) },
  { key: "up", header: "Stores up", numeric: true, sortValue: (c) => c.stores_up, render: (c) => fmtNum(c.stores_up) },
  { key: "auto", header: "Auto fails", numeric: true, sortValue: (c) => c.auto_fails, render: (c) => fmtNum(c.auto_fails) },
];

const QUESTION_COLUMNS: PagedColumn<GoerQuestionSummary>[] = [
  {
    key: "question",
    header: "Question",
    className: "min-w-[320px] whitespace-normal",
    sortValue: (q) => q.question,
    render: (q) => (
      <>
        {q.question}
        <span className="block text-[11px] text-muted-foreground">
          {q.section}
          {q.category && q.category !== q.section ? ` · ${q.category}` : ""}
        </span>
      </>
    ),
  },
  {
    key: "failing",
    header: "Stores failing",
    numeric: true,
    sortValue: (q) => q.failing,
    render: (q) => (
      <>
        <span className="font-semibold">{q.failing}</span> of {q.stores}
      </>
    ),
  },
  {
    key: "auto",
    header: "Auto fails",
    numeric: true,
    sortValue: (q) => q.auto_fails,
    render: (q) => <span className={q.auto_fails > 0 ? cn("font-semibold", GOER_BAD) : undefined}>{q.auto_fails}</span>,
  },
  { key: "down", header: "Went down", numeric: true, sortValue: (q) => q.went_down, render: (q) => q.went_down },
  { key: "still", header: "Still failing", numeric: true, sortValue: (q) => q.still_failing, render: (q) => q.still_failing },
  { key: "up", header: "Went up", numeric: true, sortValue: (q) => q.went_up, render: (q) => q.went_up },
];

function useStoreColumns(): PagedColumn<GoerStoreRow>[] {
  const { storeName } = useReport();
  return useMemo(() => {
    const change = (r: GoerStoreRow) =>
      r.review && r.previous ? r.review.points_score - r.previous.points_score : null;
    return [
      {
        key: "store",
        header: "Store",
        sortValue: (r) => storeName(r.store),
        render: (r) => <span className="font-medium">{storeName(r.store)}</span>,
      },
      {
        key: "date",
        header: "Reviewed",
        sortValue: (r) => r.last_review_date,
        render: (r) => {
          if (r.review) return fmtReviewDate(r.review.review_date);
          return (
            <span className="text-muted-foreground">
              {r.last_review_date ? `Not in this range (last ${fmtReviewDate(r.last_review_date)})` : "Never"}
            </span>
          );
        },
      },
      {
        key: "score",
        header: "Score",
        numeric: true,
        sortValue: (r) => r.review?.score ?? null,
        render: (r) =>
          r.review ? (
            <span className={cn("font-semibold", ratingTone(r.review.rating))}>
              {fmtScore(r.review.score)} {r.review.rating}
            </span>
          ) : (
            DASH
          ),
      },
      {
        key: "points",
        header: "W/o auto fails",
        numeric: true,
        sortValue: (r) => r.review?.points_score ?? null,
        render: (r) => fmtScore(r.review?.points_score ?? null),
      },
      {
        key: "change",
        header: "Change",
        numeric: true,
        sortValue: change,
        render: (r) => (change(r) === null ? DASH : <GoerChange value={change(r)} />),
      },
      { key: "down", header: "Went down", numeric: true, sortValue: (r) => (r.review ? r.went_down : null), render: (r) => (r.review ? r.went_down : DASH) },
      { key: "still", header: "Still failing", numeric: true, sortValue: (r) => (r.review ? r.still_failing : null), render: (r) => (r.review ? r.still_failing : DASH) },
      { key: "up", header: "Went up", numeric: true, sortValue: (r) => (r.review ? r.went_up : null), render: (r) => (r.review ? r.went_up : DASH) },
      {
        key: "auto",
        header: "Auto fails",
        numeric: true,
        sortValue: (r) => (r.review ? r.auto_fails.length : null),
        render: (r) => {
          if (!r.review) return DASH;
          return <span className={r.auto_fails.length > 0 ? cn("font-semibold", GOER_BAD) : undefined}>{r.auto_fails.length}</span>;
        },
      },
      {
        key: "focus",
        header: "Focus on",
        className: "min-w-[150px] whitespace-normal",
        render: (r) => (r.review ? r.focus.map((c) => c.name).join(", ") : DASH),
      },
    ];
  }, [storeName]);
}

/** One store's full review, loaded when its row is clicked. */
function StoreReview({ store, onClose }: { store: string; onClose: () => void }) {
  const { params, storeName } = useReport();
  const [data, setData] = useState<GoerReviewInsights | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    businessReportsService
      .getGoerReview(store, params.endDate, controller.signal)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [store, params.endDate]);

  return (
    <GoerReviewDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`GOER Review · ${storeName(store)}`}
      data={data}
      message={failed ? "Couldn't load this review. Close it and try again." : "Loading…"}
    />
  );
}

function GoerReviewsDialog({ data, onClose }: { data: GoerReviewsSection; onClose: () => void }) {
  const { storeName } = useReport();
  const [store, setStore] = useState<string | null>(null);
  const storeColumns = useStoreColumns();
  const { summary } = data;

  const tabs: ReportTab[] = [
    {
      key: "stores",
      label: "Stores",
      content: (
        <PagedTable
          key="stores"
          size="lg"
          rows={data.stores}
          columns={storeColumns}
          rowKey={ROW_KEYS.store}
          initialSort="points"
          initialDir="asc"
          searchText={(r) => `${storeName(r.store)} ${r.store}`}
          onRowClick={(r) => r.review && setStore(r.store)}
          footerNote="click a store to open its review"
        />
      ),
    },
    {
      key: "categories",
      label: "Categories",
      content: (
        <PagedTable key="categories" size="lg" rows={data.categories} columns={CATEGORY_COLUMNS} rowKey={(c) => c.name} initialSort="lost" />
      ),
    },
    {
      key: "questions",
      label: "Questions",
      content: (
        <PagedTable
          key="questions"
          size="lg"
          rows={data.questions}
          columns={QUESTION_COLUMNS}
          rowKey={ROW_KEYS.question}
          initialSort="failing"
          searchText={questionSearch}
          searchPlaceholder="Search questions…"
        />
      ),
    },
  ];

  return (
    <>
      <ReportDialog
        open
        onOpenChange={(o) => !o && onClose()}
        title="GOER Reviews"
        category="quality"
        stats={[
          { label: "Reviews", value: fmtNum(summary.reviews) },
          { label: "Stores reviewed", value: `${summary.stores_reviewed} of ${data.stores.length}` },
          { label: "Average score", value: fmtScore(summary.average_score) },
          { label: "Without auto fails", value: fmtScore(summary.average_points_score) },
          { label: "Auto-failed", value: `${summary.auto_failed} of ${summary.reviews}`, tone: summary.auto_failed > 0 ? GOER_BAD : undefined },
          { label: "Form compared", value: stores(data.form_stores), sub: data.form },
        ]}
        tabs={tabs}
      />
      {store && <StoreReview key={store} store={store} onClose={() => setStore(null)} />}
    </>
  );
}

function QuestionColumn({ questions, detail, empty }: { questions: GoerQuestionSummary[]; detail: (q: GoerQuestionSummary) => string; empty: string }) {
  if (questions.length === 0) return <p className="py-2 text-[11px] text-muted-foreground">{empty}</p>;
  return questions
    .slice(0, ROWS)
    .map((q) => <GoerLine key={ROW_KEYS.question(q)} question={q.question} detail={detail(q)} />);
}

export function BrGoerReviewsCard({ data }: { data: GoerReviewsSection }) {
  const [open, setOpen] = useState(false);
  const { summary } = data;
  const lists = useMemo(() => {
    const by = (value: (q: GoerQuestionSummary) => number) =>
      data.questions.filter((q) => value(q) > 0).sort((a, b) => value(b) - value(a));
    return { failing: by((q) => q.failing), down: by(netDown), up: by((q) => -netDown(q)) };
  }, [data.questions]);

  if (summary.reviews === 0) {
    return (
      <V1Card reportId="br-goer-reviews" title="GOER Reviews" category="quality" period="R" span={4} height={96}>
        <V1Empty icon={ClipboardCheck}>No GOER reviews in this range.</V1Empty>
      </V1Card>
    );
  }

  return (
    <V1Card
      reportId="br-goer-reviews"
      title="GOER Reviews"
      category="quality"
      period="R"
      span={4}
      height={CARD_HEIGHT}
      headerNote={`Each store's latest review in the range, against its review before · ${data.form}`}
      onExpand={() => setOpen(true)}
      className="max-lg:!h-auto"
    >
      <div className="grid h-full gap-1.5 md:grid-cols-2 lg:grid-cols-5">
        <GoerColumn title="Average score">
          <div className="space-y-2 py-1 text-[11px]">
            <p className="font-heading text-2xl font-bold leading-none tabular-nums">{fmtScore(summary.average_score)}</p>
            <p>
              <span className="text-base font-bold tabular-nums">{fmtScore(summary.average_points_score)}</span> without auto fails
            </p>
            <p className={summary.auto_failed > 0 ? cn("font-semibold", GOER_BAD) : undefined}>
              {summary.auto_failed} of {summary.reviews} reviews auto-failed
            </p>
            <p className="text-muted-foreground">
              {summary.stores_reviewed} of {stores(data.stores.length)} reviewed
            </p>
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
                detail={`${stores(c.stores_down)} down, ${c.stores_up} up`}
              />
            ))}
        </GoerColumn>

        <GoerColumn title="Failed by most stores" tone="text-amber-600 dark:text-amber-400">
          <QuestionColumn questions={lists.failing} detail={(q) => `${q.failing} of ${stores(q.stores)}`} empty="Nothing failed." />
        </GoerColumn>
        <GoerColumn title="Went down" count={lists.down.length} tone={GOER_BAD}>
          <QuestionColumn questions={lists.down} detail={(q) => `${stores(q.went_down)} down, ${q.went_up} up`} empty="Nothing went down." />
        </GoerColumn>
        <GoerColumn title="Went up" count={lists.up.length} tone={GOER_GOOD}>
          <QuestionColumn questions={lists.up} detail={(q) => `${stores(q.went_up)} up, ${q.went_down} down`} empty="Nothing went up." />
        </GoerColumn>
      </div>
      {open && <GoerReviewsDialog data={data} onClose={() => setOpen(false)} />}
    </V1Card>
  );
}
