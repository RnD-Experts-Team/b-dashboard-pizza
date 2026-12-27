"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Info, Layers, Loader2, Send, Store, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { CourseStatusBadge } from "@/components/courses/shared/course-status-badge";
import { CoursesErrorState, CourseBuilderSkeleton } from "@/components/courses/shared/courses-states";
import {
  AUDIENCES,
  blankAssignDraft,
  hasRecipients,
  validateAssign,
  type AssignDraft,
} from "@/lib/courses/assign";
import { formatDueDate, todayUtc } from "@/lib/courses/dates";
import { CourseError } from "@/lib/courses/errors";
import { useCourseBreadcrumb } from "@/lib/hooks/use-course-breadcrumb";
import { useCourse } from "@/lib/hooks/use-course";
import { useCourseAssign } from "@/lib/hooks/use-course-assign";
import { useCourseAudience } from "@/lib/hooks/use-course-audience";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import type { AssignResult } from "@/types/courses.types";
import { ChoiceList } from "./choice-list";
import { PeopleChooser } from "./people-chooser";
import { PreviewCard } from "./preview-card";

const AUDIENCE_ICON = { stores: Store, store_roles: Layers, people: Users } as const;

/**
 * Give a published course to people: pick who (whole stores, roles at stores, or
 * named people) and a due date, PREVIEW what that would do, then assign.
 *
 * The server is the referee. A preview is a dry run; Assign only works while the
 * preview on screen was made for exactly the inputs on screen. Store matching is
 * exact (someone with an "all stores" grant is not reached by picking a store), so
 * the screen says so and points at the people picker.
 */
export function AssignCourse() {
  const t = useTranslations("courses.assign");
  const params = useParams();
  const locale = useLocale();
  const errorText = useCourseErrorText();

  const rawId = params?.courseId as string | undefined;
  const courseId = rawId && /^\d{1,12}$/.test(rawId) ? Number(rawId) : null;
  const { course, loading, error, reload, refetch } = useCourse(courseId);
  useCourseBreadcrumb(courseId, course?.title);
  const audience = useCourseAudience();
  const assign = useCourseAssign(courseId);

  const [draft, setDraft] = useState<AssignDraft>(blankAssignDraft);
  const [submitted, setSubmitted] = useState(false);

  const builderHref = `/${locale}/dashboard/courses/manage/${rawId}?tab=assignments`;
  const manageHref = `/${locale}/dashboard/courses?tab=manage`;

  const validation = useMemo(() => validateAssign(draft), [draft]);
  const fresh = assign.isFresh(draft);
  const busy = assign.status !== "idle";
  const today = todayUtc();

  const storeChoices = useMemo(
    () =>
      (audience.stores ?? []).map((s) => ({
        id: s.store_number,
        label: s.name,
        hint: `${s.store_number} · ${t("list.people", { count: s.people })}`,
      })),
    [audience.stores, t],
  );
  const roleChoices = useMemo(
    () => (audience.roles ?? []).map((r) => ({ id: r.name, label: r.name, hint: t("list.people", { count: r.people }) })),
    [audience.roles, t],
  );

  const change = (patch: Partial<AssignDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    assign.clearError();
  };

  if (courseId === null || error) {
    const err = courseId === null ? new CourseError({ code: "NOT_FOUND", message: "Course not found." }) : error!;
    return (
      <div className="space-y-4">
        <BackLink href={manageHref} label={t("backToCourses")} />
        <CoursesErrorState error={err} onRetry={() => void reload()} backHref={manageHref} />
      </div>
    );
  }
  if (loading || !course) return <CourseBuilderSkeleton />;

  /* A course that can't be assigned: say why and send them back to fix it. */
  if (course.status !== "published") {
    return (
      <div className="space-y-4">
        <BackLink href={builderHref} label={t("backToCourse")} />
        <Header title={course.title} status={course.status} statusLabel={course.status_label} t={t} />
        <div role="status" className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-14 text-center">
          <Info className="h-8 w-8 text-muted-foreground" aria-hidden />
          <div className="space-y-1">
            <p className="text-sm font-medium">{t(course.status === "archived" ? "archivedTitle" : "draftTitle")}</p>
            <p className="mx-auto max-w-sm text-xs text-muted-foreground">
              {t(course.status === "archived" ? "archivedBody" : "draftBody")}
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href={builderHref}>{t("backToCourse")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const onPreview = async () => {
    setSubmitted(true);
    if (!validation.valid) return;
    await assign.previewFor(draft);
  };

  const onAssign = async () => {
    const result = await assign.assign(draft);
    if (result) toast.success(t("assigned"));
  };

  /* The server says it isn't published any more: re-read the course, the notice above takes over. */
  const staleCourse = assign.error?.code === "COURSE_NOT_PUBLISHED" || assign.error?.code === "COURSE_ARCHIVED";

  if (assign.done) {
    return (
      <div className="space-y-4">
        <BackLink href={builderHref} label={t("backToCourse")} />
        <Header title={course.title} status={course.status} statusLabel={course.status_label} t={t} />
        <DoneCard
          result={assign.done}
          dueDate={formatDueDate(draft.dueDate, locale)}
          announced={draft.announce}
          builderHref={builderHref}
          onMore={() => {
            assign.reset();
            setDraft(blankAssignDraft());
            setSubmitted(false);
          }}
        />
      </div>
    );
  }

  const audienceError = submitted ? validation.errors.audience : undefined;
  const dueError = submitted ? validation.errors.dueDate : undefined;
  const loadingLists = audience.loading;
  const canAssign = fresh && assign.preview !== null && hasRecipients(assign.preview);

  return (
    <div className="space-y-4">
      <BackLink href={builderHref} label={t("backToCourse")} />
      <Header title={course.title} status={course.status} statusLabel={course.status_label} t={t} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <div className="min-w-0 space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
          {/* 1 · Who */}
          <fieldset className="min-w-0 space-y-3" disabled={busy}>
            <legend className="font-heading text-sm font-semibold">{t("who.title")}</legend>

            <div role="radiogroup" aria-label={t("who.title")} className="grid gap-1 rounded-lg border p-1 sm:grid-cols-3">
              {AUDIENCES.map((kind) => {
                const Icon = AUDIENCE_ICON[kind];
                const on = draft.audience === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => change({ audience: kind })}
                    className={cn(
                      "flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                    {t(`who.${kind}.label`)}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">{t(`who.${draft.audience}.help`)}</p>

            {draft.audience !== "people" && (
              <p role="note" className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  {t("who.exactNote")}{" "}
                  <button
                    type="button"
                    className="font-medium text-foreground underline underline-offset-2"
                    onClick={() => change({ audience: "people" })}
                  >
                    {t("who.pickByName")}
                  </button>
                </span>
              </p>
            )}

            {loadingLists && draft.audience !== "people" ? (
              <div className="space-y-2" aria-hidden>
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-40 w-full rounded-lg" />
              </div>
            ) : audience.error && draft.audience !== "people" ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 px-3 py-3 text-xs text-destructive">
                <span>{errorText(audience.error)}</span>
                <Button type="button" variant="outline" size="sm" className="h-7" onClick={audience.reload}>
                  {t("retry")}
                </Button>
              </div>
            ) : (
              <>
                {draft.audience === "stores" && (
                  <ChoiceList
                    items={storeChoices}
                    selected={draft.stores}
                    onChange={(stores) => change({ stores })}
                    label={t("who.stores.label")}
                    searchPlaceholder={t("who.stores.search")}
                    invalid={audienceError === "noStores"}
                  />
                )}

                {draft.audience === "store_roles" && (
                  <div className="space-y-3">
                    <ChoiceList
                      items={roleChoices}
                      selected={draft.roles}
                      onChange={(roles) => change({ roles })}
                      label={t("who.store_roles.label")}
                      searchPlaceholder={t("who.store_roles.search")}
                      invalid={audienceError === "noRoles"}
                    />
                    <div className="space-y-2">
                      <p className="text-sm font-medium">{t("who.where.title")}</p>
                      <div role="radiogroup" aria-label={t("who.where.title")} className="inline-flex rounded-md border p-0.5">
                        {(["all", "some"] as const).map((scope) => (
                          <button
                            key={scope}
                            type="button"
                            role="radio"
                            aria-checked={draft.roleScope === scope}
                            onClick={() => change({ roleScope: scope })}
                            className={cn(
                              "rounded px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              draft.roleScope === scope
                                ? "bg-secondary text-secondary-foreground"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {t(`who.where.${scope}`)}
                          </button>
                        ))}
                      </div>
                      {draft.roleScope === "all" ? (
                        <p className="text-xs text-muted-foreground">{t("who.where.allHint")}</p>
                      ) : (
                        <ChoiceList
                          items={storeChoices}
                          selected={draft.roleStores}
                          onChange={(roleStores) => change({ roleStores })}
                          label={t("who.where.some")}
                          searchPlaceholder={t("who.stores.search")}
                          invalid={audienceError === "noRoleStores"}
                        />
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {draft.audience === "people" && (
              <PeopleChooser
                selected={draft.people}
                onChange={(people) => change({ people })}
                stores={audience.stores ?? []}
                invalid={audienceError === "noPeople"}
              />
            )}

            {audienceError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {t(`errors.${audienceError}`)}
              </p>
            )}
          </fieldset>

          {/* 2 · When */}
          <div className="space-y-2">
            <p id="assign-due-label" className="font-heading text-sm font-semibold">
              {t("when.title")}
            </p>
            <div className="max-w-xs" role="group" aria-labelledby="assign-due-label">
              <DatePicker
                value={draft.dueDate}
                onChange={(dueDate) => change({ dueDate })}
                placeholder={t("when.placeholder")}
                disabled={busy}
                fromYear={Number(today.slice(0, 4))}
                toYear={Number(today.slice(0, 4)) + 3}
              />
            </div>
            <p className="text-xs text-muted-foreground">{t("when.hint", { today: formatDueDate(today, locale) })}</p>
            {dueError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {t(`errors.due.${dueError}`)}
              </p>
            )}
          </div>

          {/* 3 · Announcement (optional) */}
          <div className="flex items-start justify-between gap-3 border-t pt-4">
            <div className="min-w-0 space-y-0.5">
              <Label htmlFor="assign-announce" className="leading-snug">
                {t("announce.label")}
              </Label>
              <p id="assign-announce-help" className="text-xs text-muted-foreground">
                {t("announce.help")}
                {course.course_type?.name && (
                  <>
                    {" "}
                    <span dir="auto">{t("announce.shownAs", { type: course.course_type.name })}</span>
                  </>
                )}
              </p>
            </div>
            <Switch
              id="assign-announce"
              checked={draft.announce}
              onCheckedChange={(announce) => change({ announce })}
              disabled={busy}
              aria-describedby="assign-announce-help"
              className="mt-0.5"
            />
          </div>

          {/* Server refusal */}
          {assign.error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="flex-1">{errorText(assign.error)}</span>
              {staleCourse && (
                <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => void refetch()}>
                  {t("recheck")}
                </Button>
              )}
            </div>
          )}

          {/* 4 · Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onPreview} disabled={busy} className="gap-1.5">
              {assign.status === "previewing" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {fresh ? t("actions.previewAgain") : t("actions.preview")}
            </Button>
            <Button type="button" onClick={onAssign} disabled={busy || !canAssign} className="gap-1.5">
              {assign.status === "assigning" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {canAssign && assign.preview
                ? t("actions.assignTo", { count: assign.preview.new + assign.preview.reactivate })
                : t("actions.assign")}
            </Button>
          </div>
          {fresh && assign.preview && !hasRecipients(assign.preview) && (
            <p role="status" className="text-end text-xs text-muted-foreground">
              {t("nobodyNew")}
            </p>
          )}
          {!fresh && (
            <p className="text-end text-xs text-muted-foreground">{t("previewFirst")}</p>
          )}
        </div>

        <div className="lg:sticky lg:top-4">
          <PreviewCard result={assign.preview} stale={!fresh} loading={assign.status === "previewing"} announce={draft.announce} selfHint={course.is_public !== undefined} />
        </div>
      </div>
    </div>
  );
}

function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Button variant="ghost" size="sm" asChild className="-ms-2">
      <Link href={href}>
        <ArrowLeft className="me-1.5 h-4 w-4 rtl:rotate-180" />
        {label}
      </Link>
    </Button>
  );
}

function Header({
  title,
  status,
  statusLabel,
  t,
}: {
  title: string;
  status: Parameters<typeof CourseStatusBadge>[0]["status"];
  statusLabel?: string;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading text-xl font-semibold sm:text-2xl">{t("title")}</h2>
        <CourseStatusBadge status={status} label={statusLabel} />
      </div>
      <p className="text-sm text-muted-foreground break-words" dir="auto">
        {title}
      </p>
    </div>
  );
}

function DoneCard({
  result,
  dueDate,
  announced,
  builderHref,
  onMore,
}: {
  result: AssignResult;
  dueDate: string;
  announced: boolean;
  builderHref: string;
  onMore: () => void;
}) {
  const t = useTranslations("courses.assign.done");
  const given = result.new + result.reactivate;
  return (
    <section role="status" className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
        <div className="space-y-1">
          <h3 className="font-heading text-base font-semibold">{t("title")}</h3>
          <p className="text-sm text-muted-foreground">{t("body", { count: given, date: dueDate })}</p>
        </div>
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t pt-3 text-sm">
        <Count value={result.new} label={t("new")} />
        <Count value={result.reactivate} label={t("reactivated")} />
        <Count value={result.already} label={t("already")} />
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">{t(announced ? "notified" : "notNotified")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link href={builderHref}>{t("viewAssignments")}</Link>
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onMore}>
          {t("assignMore")}
        </Button>
      </div>
    </section>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dd className="font-semibold tabular-nums">{value}</dd>
      <dt className="text-muted-foreground">{label}</dt>
    </div>
  );
}
