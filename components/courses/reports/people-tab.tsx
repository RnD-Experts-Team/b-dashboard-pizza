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
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={inputId}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("placeholder")}
          aria-label={t("label")}
          autoComplete="off"
          className="h-9 ps-9 pe-9"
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
        <div className="overflow-hidden rounded-xl border bg-card">
          <table className="w-full table-fixed text-sm" aria-label={t("results")}>
            <thead className="bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start">{t("person")}</th>
                <th className="hidden w-1/3 px-3 py-2 text-start sm:table-cell">{t("stores")}</th>
                <th className="w-10 px-3 py-2">
                  <span className="sr-only">{t("open")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {search.people.map((person) => (
                // The whole row opens it for a mouse; the name is the button for keyboards.
                <tr
                  key={person.id}
                  onClick={() => setOpenId(person.id)}
                  className="cursor-pointer border-t transition-colors hover:bg-muted/40"
                >
                  <td className="px-3 py-2.5">
                    <button type="button" dir="auto" className="block max-w-full truncate font-medium hover:underline">
                      {person.name}
                    </button>
                    <p className="truncate text-xs text-muted-foreground">
                      <bdi>{person.email}</bdi>
                    </p>
                  </td>
                  <td className="hidden truncate px-3 py-2.5 text-xs text-muted-foreground sm:table-cell">
                    {person.stores.length === 0
                      ? "—"
                      : `${person.stores.slice(0, 3).join(", ")}${person.stores.length > 3 ? ` +${person.stores.length - 3}` : ""}`}
                  </td>
                  <td className="px-3 py-2.5 text-end">
                    <ChevronRight className="inline h-4 w-4 text-muted-foreground rtl:rotate-180" aria-hidden />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
