"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ListChecks, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/toolbox-tickets/admin/confirm-dialog";
import { CourseBuilderSkeleton, CoursesErrorState, useManageHref } from "@/components/courses/shared/courses-states";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import type { CourseTransitionAction } from "@/lib/courses/status";
import { useCourse } from "@/lib/hooks/use-course";
import { useCourseBreadcrumb } from "@/lib/hooks/use-course-breadcrumb";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useEverTrue } from "@/lib/hooks/use-ever-true";
import { useLocaleDir } from "@/lib/hooks/use-locale-dir";
import { useTranscodeRefresh } from "@/lib/hooks/use-transcode-refresh";
import type { CourseReadinessProblem, CourseStatus, UpdateCoursePayload } from "@/types/courses.types";
import { AssignmentsPanel } from "./assignments-panel";
import { BuilderHeader } from "./builder-header";
import { LessonsPanel } from "./lessons-panel";
import { ReadinessCard } from "./readiness-problems";

/** Loads the first time Edit details is pressed, then stays mounted. */
const EditDetailsDialog = dynamic(() => import("./edit-details-dialog").then((m) => m.EditDetailsDialog), {
  ssr: false,
});

type BuilderTab = "lessons" | "assignments";
const TABS: readonly BuilderTab[] = ["lessons", "assignments"];
const DEFAULT_TAB: BuilderTab = "lessons";

/** Refusals that mean "what you are looking at is out of date": re-read quietly. */
const STALE_CODES = new Set(["COURSE_STATUS_TRANSITION", "COURSE_ARCHIVED", "COURSE_NOT_PUBLISHED"]);

/**
 * One course for HQ: header with the status buttons, then Lessons · Details ·
 * Assignments (the tab is in the URL). The server is the referee: the buttons are
 * the course's `allowed_transitions`, a refused Publish lists every problem, and
 * an archived course shows no edit controls.
 */
export function CourseBuilder() {
  return (
    <Suspense fallback={<CourseBuilderSkeleton />}>
      <CourseBuilderScreen />
    </Suspense>
  );
}

function CourseBuilderScreen() {
  const t = useTranslations("courses.builder");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const params = useParams();
  const dir = useLocaleDir();
  const errorText = useCourseErrorText();
  const manageHref = useManageHref();

  const rawId = params?.courseId as string | undefined;
  const courseId = rawId && /^\d{1,12}$/.test(rawId) ? Number(rawId) : null;
  const { course, loading, refreshing, error, reload, refetch, update } = useCourse(courseId);
  useCourseBreadcrumb(courseId, course?.title);
  useTranscodeRefresh(course, refetch);

  const [busyAction, setBusyAction] = useState<CourseTransitionAction | null>(null);
  const [problems, setProblems] = useState<CourseReadinessProblem[]>([]);
  const [confirmArchive, setConfirmArchive] = useState(false);
  // The move that would make a public course published, waiting for a yes.
  const [confirmPublish, setConfirmPublish] = useState<CourseTransitionAction | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const editMounted = useEverTrue(editOpen);

  const requested = searchParams.get("tab") as BuilderTab | null;
  const tab: BuilderTab = requested && TABS.includes(requested) ? requested : DEFAULT_TAB;

  // Details used to be a tab: an old `?tab=details` link opens the popup instead.
  const wantsDetails = searchParams.get("tab") === "details";
  useEffect(() => {
    if (!wantsDetails || !course?.is_editable) return;
    setEditOpen(true);
    const q = new URLSearchParams(searchParams.toString());
    q.delete("tab");
    const qs = q.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [wantsDetails, course?.is_editable, pathname, router, searchParams]);

  const setTab = useCallback(
    (next: string) => {
      const q = new URLSearchParams(searchParams.toString());
      if (next === DEFAULT_TAB) q.delete("tab");
      else q.set("tab", next);
      const qs = q.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Problems belong to the moment they were reported: another status means they are stale.
  const status = course?.status;
  useEffect(() => setProblems([]), [status, courseId]);

  const back = (
    <Button variant="ghost" size="sm" asChild className="-ms-2 w-fit">
      <Link href={manageHref}>
        <ArrowLeft className="me-1.5 h-4 w-4 rtl:rotate-180" />
        {t("back")}
      </Link>
    </Button>
  );

  // A malformed id is just a course that doesn't exist.
  const pageError =
    courseId === null ? new CourseError({ code: "NOT_FOUND", message: "Course not found." }) : error;

  if (pageError) {
    return (
      <div className="space-y-4">
        {back}
        <CoursesErrorState error={pageError} onRetry={() => void reload()} backHref={manageHref} />
      </div>
    );
  }

  if (loading || !course) return <CourseBuilderSkeleton />;

  /** Runs a status change. Rejects after telling the user, so a confirm dialog can stay open. */
  const transition = async (action: CourseTransitionAction, to: CourseStatus) => {
    setBusyAction(action);
    try {
      await update({ status: to as UpdateCoursePayload["status"] });
      setProblems([]);
      toast.success(t(`transitioned.${action}`));
    } catch (e) {
      const err = parseCourseError(e);
      if (err.code === "COURSE_NOT_READY" && err.problems.length > 0) {
        setProblems(err.problems);
      } else {
        toast.error(errorText(err));
        if (STALE_CODES.has(err.code)) void refetch();
      }
      throw err;
    } finally {
      setBusyAction(null);
    }
  };

  const onTransition = (action: CourseTransitionAction, to: CourseStatus) => {
    if (action === "archive") {
      setConfirmArchive(true);
      return;
    }
    // Publishing a public course notifies everyone, and that cannot be taken back.
    if (to === "published" && course.is_public) {
      setConfirmPublish(action);
      return;
    }
    // Nothing else to do on failure: `transition` already told the user.
    void transition(action, to).catch(() => {});
  };

  const saveDetails = async (payload: UpdateCoursePayload) => {
    try {
      return await update(payload);
    } catch (e) {
      const err = parseCourseError(e);
      if (STALE_CODES.has(err.code)) void refetch();
      throw err;
    }
  };

  /** After any lesson write: read the course again so the screen shows what the server holds. */
  const lessonsChanged = async () => {
    setProblems([]); // a publish refusal from before the change may no longer be true
    const err = await refetch();
    if (err) toast.error(errorText(err));
  };

  /** Sends every lesson id in the new order. Rejects (after telling the user) so the list rolls back. */
  const reorderLessons = async (ids: number[]) => {
    try {
      await update({ lesson_order: ids });
    } catch (e) {
      const err = parseCourseError(e);
      toast.error(errorText(err));
      if (err.code === "LESSON_ORDER_MISMATCH" || STALE_CODES.has(err.code)) void refetch();
      throw err;
    }
  };

  return (
    <div className="space-y-4">
      {back}
      <BuilderHeader
        course={course}
        busyAction={busyAction}
        onTransition={onTransition}
        onEditDetails={() => setEditOpen(true)}
        onRefresh={async () => {
          const err = await refetch();
          if (err) toast.error(errorText(err));
        }}
        refreshing={refreshing}
      />

      {problems.length > 0 && (
        <ReadinessCard
          problems={problems}
          lessons={course.lessons}
          onShowLessons={() => setTab("lessons")}
          onDismiss={() => setProblems([])}
        />
      )}

      <Tabs value={tab} onValueChange={setTab} dir={dir}>
        <div className="-mx-1 overflow-x-auto px-1">
          <TabsList className="h-auto w-max flex-nowrap gap-1 p-1">
            <TabsTrigger value="lessons" className="gap-1.5">
              <ListChecks className="h-3.5 w-3.5" />
              {t("tabs.lessons")}
              <span className="text-xs tabular-nums text-muted-foreground">{course.lessons.length}</span>
            </TabsTrigger>
            <TabsTrigger value="assignments" className="gap-1.5">
              <Users className="h-3.5 w-3.5" />
              {t("tabs.assignments")}
              <span className="text-xs tabular-nums text-muted-foreground">{course.assignments.length}</span>
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="lessons" className="mt-4">
          {tab === "lessons" && (
            <LessonsPanel course={course} problems={problems} onChanged={lessonsChanged} onReorder={reorderLessons} />
          )}
        </TabsContent>
        <TabsContent value="assignments" className="mt-4">
          {tab === "assignments" && (
            <AssignmentsPanel
              assignments={course.assignments}
              isPublished={course.status === "published"}
            />
          )}
        </TabsContent>
      </Tabs>

      {editMounted && (
        <EditDetailsDialog open={editOpen} onOpenChange={setEditOpen} course={course} onSave={saveDetails} />
      )}

      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={t("archiveConfirm.title")}
        description={t("archiveConfirm.description", { title: course.title })}
        confirmLabel={t("actions.archive")}
        destructive
        onConfirm={() => transition("archive", "archived")}
      />

      <ConfirmDialog
        open={confirmPublish !== null}
        onOpenChange={(open) => !open && setConfirmPublish(null)}
        title={t("publishPublicConfirm.title")}
        description={t("publishPublicConfirm.description", { title: course.title })}
        confirmLabel={t(`actions.${confirmPublish ?? "publish"}`)}
        onConfirm={() =>
          transition(confirmPublish ?? "publish", "published").catch((e) => {
            // The "not ready" list is on the page behind: close the dialog to show it.
            if (parseCourseError(e).code !== "COURSE_NOT_READY") throw e;
          })
        }
      />
    </div>
  );
}
