"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { REVIEW_TABS, type ReviewTab } from "@/lib/hooks/use-task-review";
import { peopleRows, splitRows, templateRows, type DateRange, type ReviewRow, type ReviewView } from "@/lib/perfect-day/review";
import type { OversightCounts } from "@/types/perfect-day-review.types";
import { ReviewTable } from "./review-table";

const isTab = (value: string): value is ReviewTab => (REVIEW_TABS as readonly string[]).includes(value);

interface ReviewTabsProps {
  tab: ReviewTab;
  onTab: (tab: ReviewTab) => void;
  counts: OversightCounts;
  previous: OversightCounts | null;
  range: DateRange;
  today: string;
  /** The Stores rows, already built for the story. */
  stores: ReviewRow[];
  /** "Today", "This week": the header of the bar column. */
  period: string;
  onOpen: (view: ReviewView) => void;
}

/** Stores · N need a look, Tasks, People: the same row layout with its own first and last column. */
export function ReviewTabs({ tab, onTab, counts, previous, range, today, stores, period, onOpen }: ReviewTabsProps) {
  const t = useTranslations("perfectDayReview");
  const tasks = useMemo(() => templateRows(counts, previous, range, today), [counts, previous, range, today]);
  const people = useMemo(() => peopleRows(counts), [counts]);
  const needLook = splitRows(stores).look.length;

  return (
    <Tabs value={tab} onValueChange={(next) => isTab(next) && onTab(next)} className="gap-3">
      <TabsList className="w-fit">
        <TabsTrigger value="stores" className="px-4">
          {needLook > 0 ? t("tabs.storesLook", { n: needLook }) : t("tabs.stores")}
        </TabsTrigger>
        <TabsTrigger value="tasks" className="px-4">
          {t("tabs.tasks")}
        </TabsTrigger>
        <TabsTrigger value="people" className="px-4">
          {t("tabs.people")}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="stores">
        <ReviewTable
          rows={stores}
          unit="stores"
          firstHeader={t("table.store")}
          rangeHeader={period}
          lastHeader={t("table.slips")}
          showDays
          today={today}
          ariaLabel={t("table.storesAria")}
          onOpen={(row) => onOpen({ kind: "store", store: row.id, name: row.subtitle, template: null })}
        />
      </TabsContent>
      <TabsContent value="tasks">
        <ReviewTable
          rows={tasks}
          unit="tasks"
          firstHeader={t("table.task")}
          rangeHeader={period}
          lastHeader={t("table.slipsAt")}
          showDays
          today={today}
          ariaLabel={t("table.tasksAria")}
          onOpen={(row) => onOpen({ kind: "template", templateId: Number(row.id), name: row.title })}
        />
      </TabsContent>
      <TabsContent value="people" className="space-y-2">
        <ReviewTable
          rows={people}
          unit="people"
          firstHeader={t("table.person")}
          rangeHeader={period}
          lastHeader={t("table.stores")}
          showDays={false}
          today={today}
          ariaLabel={t("table.peopleAria")}
          onOpen={(row) => onOpen({ kind: "person", userId: Number(row.id), name: row.title })}
        />
        <p className="text-[11px] text-muted-foreground">{t("footnote")}</p>
      </TabsContent>
    </Tabs>
  );
}
