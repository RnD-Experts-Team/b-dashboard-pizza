"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { SheetTitle } from "@/components/ui/sheet";
import { doneCount, EMPTY_COUNTS, type ReviewView } from "@/lib/perfect-day/review";
import type { OversightTask } from "@/types/perfect-day-review.types";
import type { ReviewContext } from "./kit";
import { OutcomeList } from "./outcome-list";

type PersonViewState = Extract<ReviewView, { kind: "person" }>;

const userOf = (ctx: ReviewContext, userId: number) => ctx.counts.by_user.find((u) => u.user_id === userId) ?? null;

/** Name, the stores they worked, and "31 done · 2 overdue · 4 late · 1 missed · 2 skipped · 1 rejected". */
export function PersonHeading({ view, ctx }: { view: PersonViewState; ctx: ReviewContext }) {
  const t = useTranslations("perfectDayReview.person");
  const user = userOf(ctx, view.userId);
  return (
    <div className="space-y-0.5 pe-8">
      <SheetTitle className="text-base">{view.name}</SheetTitle>
      {user && (
        <>
          <p className="text-sm text-muted-foreground">{t("stores", { stores: user.stores.join(", ") })}</p>
          <p className="text-sm text-muted-foreground">
            {t("summary", {
              done: doneCount(user),
              overdue: user.overdue,
              late: user.late_done,
              missed: user.missed,
              skipped: user.skipped,
              rejected: user.rejected,
            })}
          </p>
        </>
      )}
    </div>
  );
}

/** The same chips and list as a store, for one person. Every row names its store. */
export function PersonBody({ view, ctx, onOpenTask }: { view: PersonViewState; ctx: ReviewContext; onOpenTask: (task: OversightTask) => void }) {
  const counts = userOf(ctx, view.userId) ?? EMPTY_COUNTS;
  const query = useMemo(
    () => ({ stores: ctx.stores, from: ctx.range.from, to: ctx.range.to, templates: ctx.templates, all: ctx.all, userId: view.userId }),
    [ctx.stores, ctx.range, ctx.templates, ctx.all, view.userId],
  );
  return <OutcomeList query={query} counts={counts} asOfMs={ctx.asOfMs} showStore onOpenTask={onOpenTask} />;
}
