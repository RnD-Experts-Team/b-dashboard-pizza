"use client";

import { ChevronLeft } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader } from "@/components/ui/sheet";
import type { ReviewView } from "@/lib/perfect-day/review";
import type { OversightTask } from "@/types/perfect-day-review.types";
import type { ReviewContext } from "./kit";
import { PersonBody, PersonHeading } from "./person-view";
import { StoreBody, StoreHeading, TemplateBody, TemplateHeading } from "./store-view";
import { TaskBody, TaskHeading } from "./task-view";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The one sheet of the page: store or person, then task, then its steps.    */
/*  A back stack: "‹ Back" shows as soon as there is something to go back to. */
/* ────────────────────────────────────────────────────────────────────────── */

interface ReviewSheetProps {
  /** Empty = closed. The last entry is the view on screen. */
  stack: ReviewView[];
  ctx: ReviewContext;
  onPush: (view: ReviewView) => void;
  onBack: () => void;
  onClose: () => void;
}

function Heading({ view, ctx }: { view: ReviewView; ctx: ReviewContext }) {
  if (view.kind === "store") return <StoreHeading view={view} ctx={ctx} />;
  if (view.kind === "template") return <TemplateHeading view={view} ctx={ctx} />;
  if (view.kind === "person") return <PersonHeading view={view} ctx={ctx} />;
  return <TaskHeading view={view} />;
}

function Body({ view, ctx, onPush }: { view: ReviewView; ctx: ReviewContext; onPush: (view: ReviewView) => void }) {
  const openTask = (task: OversightTask) => onPush({ kind: "task", store: task.store_id, id: task.id, name: task.template.name });
  if (view.kind === "store") return <StoreBody view={view} ctx={ctx} onOpenTask={openTask} />;
  if (view.kind === "template") return <TemplateBody view={view} ctx={ctx} onPush={onPush} />;
  if (view.kind === "person") return <PersonBody view={view} ctx={ctx} onOpenTask={openTask} />;
  return <TaskBody view={view} onPush={onPush} />;
}

export function ReviewSheet({ stack, ctx, onPush, onBack, onClose }: ReviewSheetProps) {
  const t = useTranslations("perfectDayReview.sheet");
  const side = useLocale() === "ar" ? "left" : "right";
  const view = stack.at(-1);

  return (
    <Sheet open={stack.length > 0} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side={side} aria-describedby={undefined} className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        {view && (
          <>
            <SheetHeader className="gap-2 border-b">
              {stack.length > 1 && (
                <Button type="button" variant="ghost" size="sm" className="-ms-2 h-7 w-fit gap-1 px-2 text-xs text-muted-foreground" onClick={onBack}>
                  <ChevronLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />
                  {t("back")}
                </Button>
              )}
              <Heading view={view} ctx={ctx} />
            </SheetHeader>
            {/* One key per view, so the chips and the list of the next view start fresh. */}
            <div key={JSON.stringify(view)} className="min-h-0 flex-1 overflow-y-auto p-4">
              <Body view={view} ctx={ctx} onPush={onPush} />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
