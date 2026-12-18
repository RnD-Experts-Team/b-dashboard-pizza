"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ChevronRight, Loader2, Search, UserSearch, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PersonHistoryDialog } from "./person-history-dialog";
import { CoursesEmptyState, CoursesErrorState } from "@/components/courses/shared/courses-states";
import { PEOPLE_MIN_CHARS, useCoursePeopleSearch } from "@/lib/hooks/use-course-audience";

export function personHistoryHref(locale: string, userId: number): string {
  return `/${locale}/dashboard/courses/people/${userId}`;
}

/**
 * The People tab: find someone by name or email and open every course they
 * have. Search starts at 2 characters (the API fills `people` only then), one
 * request per pause in typing.
 */
export function PeopleTab() {
  const t = useTranslations("courses.reports.people");
  const inputId = useId();
  const [openId, setOpenId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const search = useCoursePeopleSearch(query);

  return (
    <div className="space-y-4">
      <div className="relative max-w-xl">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={inputId}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("placeholder")}
          aria-label={t("label")}
          autoComplete="off"
          className="h-10 ps-9 pe-9"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            aria-label={t("clear")}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {search.tooShort ? (
        <CoursesEmptyState
          icon={UserSearch}
          title={t("start.title")}
          body={t("start.body", { count: PEOPLE_MIN_CHARS })}
        />
      ) : search.error ? (
        <CoursesErrorState error={search.error} onRetry={search.retry} />
      ) : search.people === null ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          {t("searching")}
        </div>
      ) : search.people.length === 0 ? (
        <CoursesEmptyState icon={UserSearch} title={t("none.title")} body={t("none.body")} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card" aria-label={t("results")}>
          {search.people.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                onClick={() => setOpenId(person.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
              >
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="truncate text-sm font-medium">
                    {person.name}
                  </p>
                  <p dir="auto" className="truncate text-xs text-muted-foreground">
                    {person.email}
                    {person.stores.length > 0 && <> · {person.stores.slice(0, 3).join(", ")}{person.stores.length > 3 ? ` +${person.stores.length - 3}` : ""}</>}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <PersonHistoryDialog userId={openId} onClose={() => setOpenId(null)} />
      {search.loading && search.people !== null && (
        <p className="text-xs text-muted-foreground" role="status">
          {t("searching")}
        </p>
      )}
    </div>
  );
}

/** Used by the history page's "search again" link. */
export function PeopleSearchLink({ locale, children }: { locale: string; children: React.ReactNode }) {
  return (
    <Button variant="ghost" size="sm" asChild className="-ms-2 gap-1.5">
      <Link href={`/${locale}/dashboard/courses?tab=people`}>{children}</Link>
    </Button>
  );
}
