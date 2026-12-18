"use client";

import { CircleCheck, Flag, TriangleAlert, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { TONES, type Tone } from "@/lib/perfect-day/palette";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { Step } from "@/types/perfect-day.types";

/** The share the bar can show beyond the target before it is full. */
const BAR_MAX_PERCENT = 100;

type Verdict = "pass" | "fail" | "missing";

const VERDICT_TONE: Record<Verdict, Tone> = { pass: "done", fail: "late", missing: "due" };
const VERDICT_ICON: Record<Verdict, LucideIcon> = { pass: CircleCheck, fail: TriangleAlert, missing: Flag };

const num = (value: number | string | null | undefined): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/**
 * The percent-of-target check under an item list (pressed dough by noon):
 * target and actual, a bar with the needed line, and the server's verdict.
 * A missing target is flagged, never shown as 0 and never as a pass.
 * Nothing shows until the answer is saved: the server computes it.
 */
export function TargetReadout({ step }: { step: Step }) {
  const t = useTranslations("perfectDay.target");
  const result = step.result;
  if (!result || step.check_type !== "percent_of_target") return null;

  const needed = num(result.target?.percent_needed) ?? step.check_percent ?? null;
  const percent = num(result.percent);
  const total = num(result.target?.total);
  const actual = num(result.target?.actual);
  const required = num(result.target?.required);
  const checkedAt = result.target?.checked_at ?? result.updated_at;
  const verdicts: Array<[Verdict, boolean]> = [
    ["missing", result.target_missing === true || percent === null],
    ["pass", result.check_passed === true],
  ];
  const verdict = verdicts.find(([, applies]) => applies)?.[0] ?? "fail";
  const tone = TONES[VERDICT_TONE[verdict]];
  const Icon = VERDICT_ICON[verdict];
  const shortBy = required !== null && actual !== null ? Math.max(0, required - actual) : null;

  const words: Record<Verdict, string> = {
    missing: t("missing"),
    pass: t("pass", { percent: plain.format(percent ?? 0), time: clockTime(checkedAt) }),
    fail: shortBy !== null && shortBy > 0
      ? t("failShort", { percent: plain.format(percent ?? 0), time: clockTime(checkedAt), short: plain.format(shortBy) })
      : t("failLate", { percent: plain.format(percent ?? 0), time: clockTime(checkedAt) }),
  };

  return (
    <div className="space-y-1.5 rounded-lg border border-border/70 bg-card p-2">
      <div className="grid grid-cols-3 gap-2 text-[10px] text-muted-foreground">
        <span className="flex flex-col">
          {t("target")}
          <b className="text-[13px] font-semibold tabular-nums text-foreground">{total === null ? "–" : plain.format(total)}</b>
        </span>
        <span className="flex flex-col">
          {t("actual")}
          <b className="text-[13px] font-semibold tabular-nums text-foreground">{actual === null ? "–" : plain.format(actual)}</b>
        </span>
        <span className="flex flex-col">
          {t("checkedAt")}
          <b className="text-[13px] font-semibold tabular-nums text-foreground">{clockTime(checkedAt)}</b>
        </span>
      </div>
      {percent !== null && needed !== null && (
        <div className="relative pt-0.5">
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full", tone.fill)} style={{ width: `${Math.min(percent, BAR_MAX_PERCENT)}%` }} />
          </div>
          <span aria-hidden="true" className="absolute -top-0.5 h-3.5 w-0.5 rounded-full bg-foreground/70" style={{ insetInlineStart: `${needed}%` }} />
          <span className="mt-0.5 block text-[10px] text-muted-foreground">{t("needed", { percent: plain.format(needed) })}</span>
        </div>
      )}
      <p className={cn("flex items-start gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-medium", tone.tag)}>
        <Icon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        <span>{words[verdict]}</span>
      </p>
    </div>
  );
}
