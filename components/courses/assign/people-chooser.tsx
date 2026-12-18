"use client";

import { useId, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { togglePerson, type PickedPerson } from "@/lib/courses/assign";
import {
  addAll,
  matchesQuery,
  removeAll,
  specialistRoles,
  specialistsOf,
  staffCountByStore,
  staffOfStore,
  toPicked,
  type DirectoryPerson,
} from "@/lib/courses/directory";
import { useCourseDirectory } from "@/lib/hooks/use-course-directory";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import type { AudienceStore } from "@/types/courses.types";
import { PeoplePicker } from "./people-picker";

type Source = "store" | "specialists" | "search";
const SOURCES: readonly Source[] = ["store", "specialists", "search"];

interface PeopleChooserProps {
  selected: PickedPerson[];
  onChange: (next: PickedPerson[]) => void;
  /** Stores to browse (names + numbers), from the audience list. */
  stores: AudienceStore[];
  disabled?: boolean;
  invalid?: boolean;
}

/**
 * "Named people" on the assign screen, right on the page (no popup): three ways to
 * find people — By store (tick from a store's team), Specialists (company-wide roles),
 * By name (search any account) — and under them the ONE list of everyone chosen so far,
 * which scrolls when it is long and is cleared in a click. Every tick applies
 * at once. An account that may not list people only gets the name search, and is told why.
 */
export function PeopleChooser({ selected, onChange, stores, disabled, invalid }: PeopleChooserProps) {
  const t = useTranslations("courses.assign.pick");
  const errorText = useCourseErrorText();
  const directory = useCourseDirectory(true);
  const [source, setSource] = useState<Source>("store");

  const browse = directory.people !== null;
  const activeSource: Source = !browse && !directory.loading && !directory.error ? "search" : source;

  return (
    <div
      className={cn("@container min-w-0 rounded-lg border bg-card", invalid && "border-destructive/50", disabled && "pointer-events-none opacity-60")}
      aria-disabled={disabled || undefined}
    >
      <div className="space-y-3 p-3">
        <div role="tablist" aria-label={t("title")} className="grid grid-cols-3 gap-1 rounded-lg border p-1">
          {SOURCES.map((id) => {
            const off = id !== "search" && !browse;
            const on = activeSource === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                disabled={off}
                onClick={() => setSource(id)}
                className={cn(
                  "rounded-md px-2 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                  on ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(`tabs.${id}`)}
              </button>
            );
          })}
        </div>

        {directory.forbidden && (
          <p role="note" className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            {t("forbidden")}
          </p>
        )}

        <div className="h-[24rem] min-h-0 max-h-[70vh]">
          {directory.loading ? (
            <div className="space-y-2" role="status" aria-busy="true" aria-label={t("loading")}>
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-64 w-full rounded-lg" />
            </div>
          ) : directory.error ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 px-3 py-3 text-xs text-destructive">
              <span>{errorText(directory.error)}</span>
              <Button type="button" variant="outline" size="sm" className="h-7" onClick={directory.reload}>
                {t("retry")}
              </Button>
            </div>
          ) : activeSource === "store" && directory.people ? (
            <StorePane people={directory.people} stores={stores} draft={selected} onChange={onChange} />
          ) : activeSource === "specialists" && directory.people ? (
            <SpecialistsPane people={directory.people} draft={selected} onChange={onChange} />
          ) : (
            <div className="h-full overflow-y-auto">
              <PeoplePicker selected={selected} onChange={onChange} hideChosen />
            </div>
          )}
        </div>
      </div>

      {/* Everyone chosen so far, whichever tab they came from. */}
      <div className="border-t">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="text-sm font-medium tabular-nums" aria-live="polite">
            {t("chosen", { count: selected.length })}
          </span>
          {selected.length > 0 && (
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onChange([])}>
              {t("clear")}
            </Button>
          )}
        </div>
        {selected.length > 0 && (
          <div className="flex max-h-32 flex-wrap items-center gap-1 overflow-y-auto px-3 pb-3" aria-label={t("chosenList")}>
            {selected.map((person) => (
              <Badge key={person.id} variant="secondary" className="h-6 gap-1 ps-2 pe-1 text-xs font-normal">
                <span dir="auto">{person.name}</span>
                <button
                  type="button"
                  onClick={() => onChange(togglePerson(selected, person))}
                  aria-label={t("remove", { name: person.name })}
                  className="rounded p-0.5 hover:bg-background/60"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── By store ─────────────────────────────────────────────────────────────── */

function StorePane({
  people,
  stores,
  draft,
  onChange,
}: {
  people: DirectoryPerson[];
  stores: AudienceStore[];
  draft: PickedPerson[];
  onChange: (next: PickedPerson[]) => void;
}) {
  const t = useTranslations("courses.assign.pick");
  const tl = useTranslations("courses.assign.list");
  const [query, setQuery] = useState("");
  const [storeNumber, setStoreNumber] = useState<string>(stores[0]?.store_number ?? "");

  const staffCounts = useMemo(() => staffCountByStore(people), [people]);
  const pickedIds = useMemo(() => new Set(draft.map((p) => p.id)), [draft]);

  const shownStores = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? stores.filter((s) => `${s.name} ${s.store_number}`.toLowerCase().includes(q)) : stores;
  }, [stores, query]);

  const team = useMemo(() => staffOfStore(people, storeNumber), [people, storeNumber]);
  const store = stores.find((s) => s.store_number === storeNumber);

  /** How many of a store's team are already picked (shown beside the store). */
  const pickedIn = (number: string) => staffOfStore(people, number).filter((p) => pickedIds.has(p.id)).length;

  return (
    <div className="grid h-full min-h-0 gap-3 @[36rem]:grid-cols-[15rem_minmax(0,1fr)]">
      {/* Phones: a dropdown. Wider: the list of stores. */}
      <div className="@[36rem]:hidden">
        <Select value={storeNumber} onValueChange={setStoreNumber}>
          <SelectTrigger aria-label={t("stores.label")}>
            <SelectValue placeholder={t("stores.choose")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {stores.map((s) => (
              <SelectItem key={s.store_number} value={s.store_number}>
                {s.name} · {s.store_number}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="hidden min-h-0 flex-col rounded-lg border @[36rem]:flex">
        <div className="relative border-b p-2">
          <Search className="pointer-events-none absolute start-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("stores.search")}
            aria-label={t("stores.search")}
            className="h-8 ps-8 text-sm"
          />
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto p-1" aria-label={t("stores.label")}>
          {shownStores.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-muted-foreground">{tl("noMatch")}</li>
          ) : (
            shownStores.map((s) => {
              const on = s.store_number === storeNumber;
              const picked = pickedIn(s.store_number);
              return (
                <li key={s.store_number}>
                  <button
                    type="button"
                    aria-current={on}
                    onClick={() => setStoreNumber(s.store_number)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "bg-secondary text-secondary-foreground" : "hover:bg-muted/60",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate" dir="auto">
                        {s.name}
                      </span>
                      <span className="block text-[11px] tabular-nums text-muted-foreground">{s.store_number}</span>
                    </span>
                    {picked > 0 && (
                      <Badge variant="outline" className="h-5 px-1.5 text-[10px] tabular-nums">
                        {picked}
                      </Badge>
                    )}
                    <span className="w-6 shrink-0 text-end text-xs tabular-nums text-muted-foreground">
                      {staffCounts.get(s.store_number) ?? 0}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>

      <PersonList
        title={store ? t("team.title", { store: store.name }) : t("stores.choose")}
        people={team}
        draft={draft}
        onChange={onChange}
        empty={t("team.empty")}
      />
    </div>
  );
}

/* ── Specialists ──────────────────────────────────────────────────────────── */

function SpecialistsPane({
  people,
  draft,
  onChange,
}: {
  people: DirectoryPerson[];
  draft: PickedPerson[];
  onChange: (next: PickedPerson[]) => void;
}) {
  const t = useTranslations("courses.assign.pick");
  const [role, setRole] = useState<string>("all");
  const [query, setQuery] = useState("");

  const roles = useMemo(() => specialistRoles(people), [people]);
  const list = useMemo(
    () =>
      specialistsOf(people).filter(
        (p) => (role === "all" || p.specialistRoles.includes(role)) && matchesQuery(p, query),
      ),
    [people, role, query],
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="grid shrink-0 gap-2 sm:grid-cols-[14rem_minmax(0,1fr)]">
        <Select value={role} onValueChange={setRole}>
          <SelectTrigger aria-label={t("specialists.role")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="all">{t("specialists.allRoles")}</SelectItem>
            {roles.map((r) => (
              <SelectItem key={r.name} value={r.name}>
                {r.name} · {r.people}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("specialists.search")}
            aria-label={t("specialists.search")}
            className="ps-8"
          />
        </div>
      </div>
      <PersonList
        title={t("specialists.title")}
        people={list}
        draft={draft}
        onChange={onChange}
        empty={t("specialists.empty")}
        showRoles
        className="min-h-0 flex-1"
      />
    </div>
  );
}

/* ── One list of people with checkboxes ───────────────────────────────────── */

function PersonList({
  title,
  people,
  draft,
  onChange,
  empty,
  showRoles,
  className,
}: {
  title: string;
  people: DirectoryPerson[];
  draft: PickedPerson[];
  onChange: (next: PickedPerson[]) => void;
  empty: string;
  /** Show each person's company-wide roles (the specialists list). */
  showRoles?: boolean;
  className?: string;
}) {
  const t = useTranslations("courses.assign.pick");
  const id = useId();
  const picked = useMemo(() => new Set(draft.map((p) => p.id)), [draft]);
  const allPicked = people.length > 0 && people.every((p) => picked.has(p.id));
  const pickedHere = people.filter((p) => picked.has(p.id)).length;

  return (
    <div className={cn("flex min-h-0 flex-col rounded-lg border", className)}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5">
        <p className="min-w-0 truncate text-sm font-medium" dir="auto">
          {title}
        </p>
        <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="tabular-nums" aria-live="polite">
            {t("pickedHere", { count: pickedHere, total: people.length })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            disabled={people.length === 0}
            onClick={() => onChange(allPicked ? removeAll(draft, people) : addAll(draft, people))}
          >
            {allPicked ? t("team.deselectAll") : t("team.selectAll")}
          </Button>
        </div>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto p-1">
        {people.length === 0 ? (
          <li className="px-3 py-10 text-center text-xs text-muted-foreground">{empty}</li>
        ) : (
          people.map((person) => {
            const checkId = `${id}-${person.id}`;
            return (
              <li key={person.id}>
                <label
                  htmlFor={checkId}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/60"
                >
                  <Checkbox
                    id={checkId}
                    checked={picked.has(person.id)}
                    onCheckedChange={() => onChange(togglePerson(draft, toPicked(person)))}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm" dir="auto">
                      {person.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground" dir="ltr">
                      {person.email}
                    </span>
                  </span>
                  {showRoles && (
                    <span className="flex max-w-[45%] shrink-0 flex-wrap justify-end gap-1">
                      {person.specialistRoles.map((r) => (
                          <Badge key={r} variant="outline" className="h-5 px-1.5 text-[10px] font-normal">
                            {r}
                          </Badge>
                        ))}
                    </span>
                  )}
                </label>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
