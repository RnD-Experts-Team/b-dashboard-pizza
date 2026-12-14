"use client";

import { useState } from "react";
import { CalendarClock, ChevronDown, Layers, Store, Users, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { CoursesEmptyState } from "@/components/courses/shared/courses-states";
import { RelativeTime } from "@/components/toolbox-tickets";
import { formatDueDate } from "@/lib/courses/dates";
import type { AssignAudience, CourseAssignment } from "@/types/courses.types";
import { PeopleList, StoresRolesList } from "./assignment-who";
import { useDueWords } from "./due-words";

const AUDIENCE_ICON: Record<AssignAudience, LucideIcon> = { stores: Store, store_roles: Layers, people: Users };

/** Assignments drawn at first; the rest come with "Show more". */
const PAGE = 10;

interface AssignmentsPanelProps {
  assignments: CourseAssignment[];
  /** The course is published, so it can be assigned (the header's Assign button does that). */
  isPublished: boolean;
}

function clean(values: string[] | null | undefined): string[] {
  return (values ?? []).filter(Boolean);
}

/**
 * Every "assign" HQ made for this course, newest first, as ONE divided list (no
 * box per assignment, so ten assignments are still a calm page). A row says what
 * it was, who made it, when it is due and what it did; opening it shows WHO it
 * reached (a searchable, scrolling list, so hundreds of people stay tidy) and what
 * each result means. A lone assignment opens by itself.
 */
export function AssignmentsPanel({ assignments, isPublished }: AssignmentsPanelProps) {
  const t = useTranslations("courses.builder.assignments");
  const [limit, setLimit] = useState(PAGE);
  if (assignments.length === 0) {
    return (
      <CoursesEmptyState
        icon={Users}
        title={t("emptyTitle")}
        body={isPublished ? t("emptyBodyPublished") : t("emptyBodyDraft")}
      />
    );
  }

  const newestFirst = [...assignments].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const shown = newestFirst.slice(0, limit);
  const needsStores = shown.some((a) => a.audience !== "people" && clean(a.stores).length > 0);
  const needsPeople = shown.some((a) => a.audience === "people");

  return (
    <div className="space-y-3" data-slot="assignments-panel">
      <p className="text-sm text-muted-foreground">{t("summary", { count: assignments.length })}</p>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {shown.map((assignment) => (
          <AssignmentRow
            key={assignment.id}
            assignment={assignment}
            defaultOpen={assignments.length === 1}
            loadStores={needsStores}
            loadPeople={needsPeople}
          />
        ))}
      </ul>

      {shown.length < newestFirst.length && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
            {t("showMoreAssignments", { count: Math.min(PAGE, newestFirst.length - shown.length) })}
          </Button>
        </div>
      )}
    </div>
  );
}

/** One short phrase for who it was aimed at: "148 people", "12 stores", "2 roles at 5 stores". */
function useAudienceSummary() {
  const t = useTranslations("courses.builder.assignments");
  return (a: CourseAssignment): string => {
    const stores = clean(a.stores).length;
    const roles = clean(a.roles).length;
    if (a.audience === "people") return t("peopleCount", { count: a.user_ids?.length ?? 0 });
    if (a.audience === "store_roles") return t("rolesAtStores", { roles, stores });
    return t("countStores", { count: stores });
  };
}

function AssignmentRow({
  assignment,
  defaultOpen,
  loadStores,
  loadPeople,
}: {
  assignment: CourseAssignment;
  defaultOpen: boolean;
  loadStores: boolean;
  loadPeople: boolean;
}) {
  const t = useTranslations("courses.builder.assignments");
  const locale = useLocale();
  const dueWords = useDueWords();
  const summarize = useAudienceSummary();
  const audience = assignment.audience as AssignAudience;
  const Icon = AUDIENCE_ICON[audience] ?? Users;
  const due = dueWords(assignment.due_date);

  return (
    <Collapsible asChild defaultOpen={defaultOpen}>
      <li data-slot="assignment-row">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="group flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-start outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 active:bg-muted/60"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-muted/50 text-muted-foreground">
              <Icon className="h-4 w-4" aria-hidden />
            </span>

            <span className="min-w-0 flex-[1_1_12rem]">
              <span className="block truncate font-heading font-semibold leading-tight">
                {t(`audience.${audience}`)}
                <span className="ms-2 text-sm font-normal text-muted-foreground">{summarize(assignment)}</span>
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {assignment.assigned_by ? t("by", { name: assignment.assigned_by.name }) : t("byUnknown")} ·{" "}
                <RelativeTime value={assignment.created_at} />
              </span>
            </span>

            <span className="flex items-center gap-2 text-sm lg:w-72 lg:justify-end">
              <CalendarClock className="h-4 w-4 text-muted-foreground" aria-hidden />
              <span className="tabular-nums">{t("due", { date: formatDueDate(assignment.due_date, locale) })}</span>
              {due && (
                <Badge
                  variant="outline"
                  className={cn("h-5 px-1.5 text-[10px] font-medium", due.passed && "border-destructive/40 text-destructive")}
                >
                  {due.text}
                </Badge>
              )}
            </span>

            <span className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums lg:w-48 lg:justify-end">
              <Count value={assignment.created_count} label={t("chipNew")} />
              <Count value={assignment.skipped_count} label={t("chipHad")} />
              <Count value={assignment.reactivated_count} label={t("chipBack")} />
            </span>

            <ChevronDown
              className="ms-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
              aria-hidden
            />
            <span className="sr-only">{t("toggle")}</span>
          </button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="space-y-4 border-t bg-muted/20 px-4 py-4">
            <section className="space-y-2">
              <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t("who")}</h4>
              {audience === "people" ? (
                <PeopleList ids={assignment.user_ids ?? []} load={loadPeople} />
              ) : (
                <StoresRolesList stores={clean(assignment.stores)} roles={clean(assignment.roles)} load={loadStores} />
              )}
            </section>
          </div>
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}

/** "148 new" — the number bold, a zero quiet. */
function Count({ value, label }: { value: number; label: string }) {
  return (
    <span className={cn(value === 0 && "text-muted-foreground/60")}>
      <span className={cn("font-semibold", value > 0 && "text-foreground")}>{value}</span> {label}
    </span>
  );
}
