"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCoursePicker } from "@/lib/hooks/use-course-picker";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import type { CourseLibraryItem } from "@/types/courses.types";
import { CourseCover } from "@/components/courses/shared/course-cover";

/** A pause this long after the last key before the search is sent. */
const SEARCH_DELAY_MS = 300;

export interface PickedCourse {
  id: number;
  title: string;
}

export interface CoursePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The course the post is linked to now (marked in the list). */
  currentId: number | null;
  onPick: (course: PickedCourse) => void;
}

/**
 * "Link a course": the public, published courses of the Toolbox library, with
 * a search box and "Load more". Picking one hands back its id and title; the
 * caller turns that into the post's button.
 */
export function CoursePickerDialog({ open, onOpenChange, currentId, onPick }: CoursePickerDialogProps) {
  const t = useTranslations("announcements.composer.course");
  const tLibrary = useTranslations("courses.library");
  const errorText = useCourseErrorText();

  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search, SEARCH_DELAY_MS);
  const list = useCoursePicker(open, debounced);

  // A fresh search box every time the dialog opens.
  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  const searching = search.trim() !== "";
  // The box is ahead of the list while the pause is running: say "searching", not "no matches".
  const settling = search.trim() !== debounced.trim();
  const showSkeleton = list.loading || settling;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(40rem,calc(100dvh-2rem))] min-w-0 flex-col gap-3 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="space-y-1 px-4 pt-4 pe-12 text-start sm:px-5 sm:pt-5">
          <DialogTitle className="font-heading">{t("dialog.title")}</DialogTitle>
          <DialogDescription>{t("dialog.description")}</DialogDescription>
        </DialogHeader>

        <div className="relative px-4 sm:px-5">
          <Search
            className="pointer-events-none absolute start-7 top-1/2 size-4 -translate-y-1/2 text-muted-foreground sm:start-8"
            aria-hidden
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={tLibrary("search")}
            aria-label={tLibrary("search")}
            autoComplete="off"
            className="ps-9 pe-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {searching && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label={tLibrary("clearSearch")}
              className="absolute end-6 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden sm:end-7"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>

        <div
          className="min-h-40 flex-1 overflow-y-auto px-2 pb-3 sm:px-3"
          aria-busy={showSkeleton || undefined}
        >
          {showSkeleton ? (
            <ul className="space-y-1 px-1" aria-hidden>
              {Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="flex items-center gap-3 rounded-lg p-2">
                  <Skeleton className="h-10 w-[4.5rem] shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </li>
              ))}
            </ul>
          ) : list.error ? (
            list.error.code === "NOT_FOUND" ? (
              <Notice title={tLibrary("unavailable.title")} body={tLibrary("unavailable.body")} />
            ) : (
              <div role="alert" className="space-y-3 px-3 py-8 text-center">
                <p className="text-sm text-destructive">{errorText(list.error)}</p>
                <Button type="button" variant="outline" size="sm" onClick={list.retry}>
                  {t("retry")}
                </Button>
              </div>
            )
          ) : list.items.length === 0 ? (
            searching ? (
              <Notice title={tLibrary("noMatches.title")} body={tLibrary("noMatches.body")} />
            ) : (
              <Notice title={tLibrary("empty.title")} body={tLibrary("empty.body")} />
            )
          ) : (
            <>
              <ul className="space-y-1 px-1">
                {list.items.map((item) => (
                  <CourseRow
                    key={item.course.id}
                    item={item}
                    current={item.course.id === currentId}
                    onPick={() => onPick({ id: item.course.id, title: item.course.title })}
                  />
                ))}
              </ul>

              {list.moreError && (
                <p role="alert" className="px-3 pt-2 text-center text-xs text-destructive">
                  {errorText(list.moreError)}
                </p>
              )}
              {list.hasMore && (
                <div className="flex justify-center px-3 pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={list.loadingMore}
                    onClick={list.loadMore}
                  >
                    {list.loadingMore && (
                      <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
                    )}
                    {t("loadMore")}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="space-y-1 px-3 py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{body}</p>
    </div>
  );
}

function CourseRow({
  item,
  current,
  onPick,
}: {
  item: CourseLibraryItem;
  current: boolean;
  onPick: () => void;
}) {
  const t = useTranslations("announcements.composer.course");
  const tLibrary = useTranslations("courses.library");
  const { course } = item;
  const meta = [tLibrary("lessons", { count: course.lessons_count }), course.course_type?.name]
    .filter(Boolean)
    .join(" · ");

  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        aria-current={current || undefined}
        aria-label={t("pick", { title: course.title })}
        className={cn(
          "flex w-full min-w-0 items-center gap-3 rounded-lg border border-transparent p-2 text-start outline-none transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none",
          current && "border-border bg-muted/40",
        )}
      >
        <CourseCover url={course.cover_url} size="sm" className="h-10 w-[4.5rem] sm:h-12 sm:w-20" />
        <span className="min-w-0 flex-1">
          <span
            dir="auto"
            className="line-clamp-2 block text-sm font-medium break-words [overflow-wrap:anywhere]"
          >
            {course.title}
          </span>
          {meta && <span className="block truncate text-xs text-muted-foreground">{meta}</span>}
        </span>
        {current && (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
            <Check className="size-3.5" aria-hidden />
            {t("linked")}
          </span>
        )}
      </button>
    </li>
  );
}
