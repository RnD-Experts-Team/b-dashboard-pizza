"use client";

import { useTranslations } from "next-intl";
import { stepNeeds, stepState } from "@/lib/perfect-day/readiness";
import { cn } from "@/lib/utils";
import type { Step } from "@/types/perfect-day.types";
import type { EmployeeList } from "./answer-field";
import { StepMark, useSummaryText } from "./step-card";

interface ItemProps {
  step: Step;
  index: number;
  current: boolean;
  alert: boolean;
  employees: EmployeeList;
  onPick: () => void;
}

function StepNavItem({ step, index, current, alert, employees, onPick }: ItemProps) {
  const done = stepState(step) === "done";
  const summary = useSummaryText(step, employees);
  return (
    <li>
      <button
        type="button"
        aria-current={current ? "step" : undefined}
        onClick={onPick}
        className={cn("flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2.5 text-start transition-colors", current ? "bg-muted" : "hover:bg-muted/50")}
      >
        <StepMark index={index} done={done} alert={alert} current={current} />
        <span className="min-w-0 flex-1 pt-0.5">
          <span className={cn("block break-words text-xs leading-snug", current && "font-semibold", !current && done && "text-muted-foreground")}>{step.title}</span>
          {summary && <span className="mt-0.5 block break-words text-[11px] tabular-nums text-muted-foreground">{summary}</span>}
        </span>
      </button>
    </li>
  );
}

interface StepNavProps {
  steps: Step[];
  openId: number;
  /** Steps the server refused at "Mark done". */
  refused: ReadonlyMap<number, unknown>;
  employees: EmployeeList;
  onPick: (id: number) => void;
}

/** Every step of the task beside the open one: where you are, what is done and with what answer. One tap goes there. */
export function StepNav({ steps, openId, refused, employees, onPick }: StepNavProps) {
  const t = useTranslations("perfectDay.detail");
  return (
    <nav aria-label={t("stepsNav")}>
      <ol className="space-y-1">
        {steps.map((step, index) => (
          <StepNavItem
            key={step.id}
            step={step}
            index={index}
            current={step.id === openId}
            alert={refused.has(step.id) && stepNeeds(step).length > 0}
            employees={employees}
            onPick={() => onPick(step.id)}
          />
        ))}
      </ol>
    </nav>
  );
}
