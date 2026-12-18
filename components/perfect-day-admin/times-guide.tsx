"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { EXAMPLES, type ResultTone } from "./times-guide-data";
import { TimesGuideTimeline } from "./times-guide-timeline";

/**
 * "How times work": the setup's short guide (store time vs Damascus time, day offset, shows / late /
 * missed, four worked examples). Opened from the Triggers tab. Static content, every string in the
 * `perfectDayAdmin.guide` i18n namespace.
 */

const RULE_KEYS = ["day", "due", "follow"] as const;

const RESULT_TONE: Record<ResultTone, string> = {
  good: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  bad: "bg-rose-500/10 text-rose-800 dark:text-rose-300",
  event: "bg-violet-500/10 text-violet-800 dark:text-violet-300",
};

const MOMENT_TAGS = {
  shows: (chunks: ReactNode) => <b className="text-sky-700 dark:text-sky-300">{chunks}</b>,
  due: (chunks: ReactNode) => <b className="text-amber-700 dark:text-amber-300">{chunks}</b>,
  late: (chunks: ReactNode) => <b className="text-rose-700 dark:text-rose-300">{chunks}</b>,
  missed: (chunks: ReactNode) => <b className="text-muted-foreground">{chunks}</b>,
};

const BOLD_TAG = { b: (chunks: ReactNode) => <b className="text-foreground">{chunks}</b> };

const CARD = "bg-card rounded-xl border px-3.5";
const BODY_TEXT = "text-muted-foreground text-[13px] leading-normal";
const HEADING = "font-heading text-foreground text-sm font-semibold";

export function TimesGuideLink() {
  const t = useTranslations("perfectDayAdmin.guide");
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-sm text-xs underline underline-offset-2 outline-none focus-visible:ring-2"
        >
          {t("link")}
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-3xl">
        <SheetHeader className="gap-1 border-b pe-12">
          <SheetTitle className="text-lg">{t("title")}</SheetTitle>
          <SheetDescription className="text-foreground/80 text-[13px] leading-normal">
            {t.rich("intro", MOMENT_TAGS)}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <div className={cn(CARD, "divide-y")}>
            {RULE_KEYS.map((rule) => (
              <div key={rule} className="grid gap-x-6 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <h3 className={HEADING}>{t(`rules.${rule}.title`)}</h3>
                <p className={BODY_TEXT}>{t(`rules.${rule}.body`)}</p>
              </div>
            ))}
          </div>

          <div className={cn(CARD, "flex flex-wrap items-center gap-x-6 gap-y-1 py-2.5")}>
            <h3 className={cn(HEADING, "flex-1 basis-56")}>{t("clocks.title")}</h3>
            <p className={cn(BODY_TEXT, "flex-[999_1_20rem]")}>{t.rich("clocks.body", BOLD_TAG)}</p>
          </div>

          {EXAMPLES.map((example) => (
            <section key={example.id} className={cn(CARD, "flex flex-col gap-2 py-2.5")}>
              <h3 className={cn(HEADING, "text-[15px]")}>{t(`examples.${example.id}.title`)}</h3>
              <p className={BODY_TEXT}>
                <b className="text-foreground">{t("setAs")}</b> {t(`examples.${example.id}.setup`)}
              </p>
              <p className={BODY_TEXT}>{t(`examples.${example.id}.how`)}</p>
              <p className={cn("rounded-md px-2 py-1.5 text-[13px] leading-normal", RESULT_TONE[example.tone])}>
                <b>{t("result")}</b> {t(`examples.${example.id}.result`)}
              </p>
              <div className="mt-1 flex flex-col gap-3">
                {example.lines.map((line) => (
                  <TimesGuideTimeline
                    key={line.id}
                    line={line}
                    name={t(`examples.${example.id}.lines.${line.id}`)}
                  />
                ))}
              </div>
            </section>
          ))}

          <p className="text-muted-foreground text-xs">{t("footnote")}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
