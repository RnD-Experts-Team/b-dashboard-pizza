"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useCourseDirectory } from "@/lib/hooks/use-course-directory";
import { useCourseStores } from "@/lib/hooks/use-course-stores";

/** A search box appears once a list is longer than this. */
const SEARCH_FROM = 8;
/** How many rows are drawn at first, and added by each "Show more". */
const PAGE = 40;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function norm(value: string): string {
  return value.toLocaleLowerCase();
}

/** A small search field that clears itself with one click. */
function ListSearch({
  value,
  onChange,
  placeholder,
  clearLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  clearLabel: string;
}) {
  return (
    <div className="relative w-full sm:w-64">
      <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 ps-8 pe-8 text-sm"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={clearLabel}
          className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Who a "Named people" assignment reached. Built for hundreds: one divided list
 * that scrolls on its own (the page never grows), a search box from 9 people, and
 * "Show more" in steps of 40 so a big list doesn't draw all at once. Names and
 * emails come from the account directory; a person it doesn't know is listed last
 * by id. Without directory access only the count is shown.
 */
export function PeopleList({ ids, load }: { ids: number[]; load: boolean }) {
  const t = useTranslations("courses.builder.assignments");
  const { people, loading, forbidden } = useCourseDirectory(load);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const rows = useMemo(() => {
    const byId = new Map((people ?? []).map((p) => [p.id, p]));
    const all = ids.map((id) => {
      const p = byId.get(id);
      return { id, name: p?.name ?? "", email: p?.email ?? "", known: Boolean(p) };
    });
    all.sort((a, b) => (a.known === b.known ? a.name.localeCompare(b.name) || a.id - b.id : a.known ? -1 : 1));
    return all;
  }, [ids, people]);

  const q = norm(query.trim());
  const filtered = useMemo(
    () => (q ? rows.filter((r) => norm(r.name).includes(q) || norm(r.email).includes(q) || String(r.id) === q) : rows),
    [rows, q],
  );
  const visible = filtered.slice(0, limit);

  if (ids.length === 0) return <p className="text-sm text-muted-foreground">{t("nobody")}</p>;

  if (loading) {
    return (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-4 w-24" />
        <div className="divide-y rounded-lg border bg-card">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 px-3 py-2.5">
              <Skeleton className="h-8 w-8 rounded-full" />
              <div className="space-y-1.5">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-3 w-44" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!people) {
    // The account can't list people (or the list failed): the count is all we know.
    return (
      <p className="text-sm text-muted-foreground">
        {t("peopleCount", { count: ids.length })}
        {forbidden ? ` · ${t("namesUnavailable")}` : null}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{t("peopleCount", { count: ids.length })}</p>
        {ids.length > SEARCH_FROM && (
          <ListSearch
            value={query}
            onChange={(v) => {
              setQuery(v);
              setLimit(PAGE);
            }}
            placeholder={t("searchPeople")}
            clearLabel={t("clearSearch")}
          />
        )}
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        {filtered.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("noMatches", { query: query.trim() })}</p>
        ) : (
          <ul className="max-h-80 divide-y overflow-y-auto" aria-label={t("who")}>
            {visible.map((person) => (
              <li key={person.id} className="flex items-center gap-3 px-3 py-2">
                <span
                  aria-hidden
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-muted text-[11px] font-semibold text-muted-foreground"
                >
                  {person.known ? initials(person.name) : "#"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium" title={person.name}>
                    {person.known ? person.name : t("unknownPerson", { id: person.id })}
                  </span>
                  {person.email && (
                    <span className="block truncate text-xs text-muted-foreground" title={person.email}>
                      {person.email}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {filtered.length > PAGE && (
          <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
            <span className="tabular-nums">{t("shown", { shown: visible.length, total: filtered.length })}</span>
            {visible.length < filtered.length && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setLimit((n) => n + PAGE)}
              >
                {t("showMore", { count: Math.min(PAGE, filtered.length - visible.length) })}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Whole stores, or roles at stores: roles as labels, stores by name and number (searchable when many). */
export function StoresRolesList({ stores, roles, load }: { stores: string[]; roles: string[]; load: boolean }) {
  const t = useTranslations("courses.builder.assignments");
  const { stores: known } = useCourseStores(load);
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const byNumber = new Map((known ?? []).map((s) => [s.store_number, s.name]));
    return stores
      .map((code) => ({ code, name: byNumber.get(code) ?? "" }))
      .sort((a, b) => (a.name || a.code).localeCompare(b.name || b.code));
  }, [stores, known]);

  const q = norm(query.trim());
  const filtered = q ? rows.filter((r) => norm(r.name).includes(q) || norm(r.code).includes(q)) : rows;

  if (stores.length === 0 && roles.length === 0) return <p className="text-sm text-muted-foreground">{t("nobody")}</p>;

  return (
    <div className="space-y-3">
      {roles.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">{t("rolesLabel", { count: roles.length })}</p>
          <div className="flex flex-wrap gap-1.5">
            {roles.map((name) => (
              <Badge key={name} variant="secondary" className="h-6 px-2 text-xs font-medium">
                {name}
              </Badge>
            ))}
          </div>
        </div>
      )}
      {stores.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{t(roles.length > 0 ? "atStores" : "storesLabel", { count: stores.length })}</p>
            {stores.length > SEARCH_FROM && (
              <ListSearch value={query} onChange={setQuery} placeholder={t("searchStores")} clearLabel={t("clearSearch")} />
            )}
          </div>
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noMatches", { query: query.trim() })}</p>
          ) : (
            <ul className="grid max-h-72 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map(({ code, name }) => (
                <li key={code} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-card px-3 py-1.5">
                  <span className="truncate text-sm font-medium" title={name || code}>
                    {name || code}
                  </span>
                  {name && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{code}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
