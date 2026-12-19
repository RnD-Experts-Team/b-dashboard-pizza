"use client";

import { Loader2, Search, X } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { togglePerson, type PickedPerson } from "@/lib/courses/assign";
import { PEOPLE_MIN_CHARS, useCoursePeopleSearch } from "@/lib/hooks/use-course-audience";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";

interface PeoplePickerProps {
  selected: PickedPerson[];
  onChange: (next: PickedPerson[]) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** The caller shows the chosen people itself (the Choose people dialog does). */
  hideChosen?: boolean;
}

/**
 * Pick named people: type 2+ characters, tick who you mean. The server answers a
 * search with at most a short list, so there is no paging. Picks are kept as
 * objects (name + email) so they stay named in the chips whatever the search shows
 * next.
 */
export function PeoplePicker({ selected, onChange, disabled, invalid, hideChosen }: PeoplePickerProps) {
  const t = useTranslations("courses.assign.people");
  const errorText = useCourseErrorText();
  const [query, setQuery] = useState("");
  const search = useCoursePeopleSearch(query);
  const picked = new Set(selected.map((p) => p.id));

  return (
    <div className="space-y-2">
      {!hideChosen && selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-1" aria-label={t("chosen")}>
          {selected.map((person) => (
            <Badge key={person.id} variant="secondary" className="h-6 gap-1 ps-2 pe-1 text-xs font-normal">
              <span dir="auto">{person.name}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(togglePerson(selected, person))}
                aria-label={t("remove", { name: person.name })}
                className="rounded p-0.5 hover:bg-background/60"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          {selected.length > 1 && (
            <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" disabled={disabled} onClick={() => onChange([])}>
              {t("removeAll")}
            </Button>
          )}
        </div>
      )}

      <div className={cn("rounded-lg border bg-card", invalid && "border-destructive/50")}>
        <div className="relative border-b p-2">
          <Search className="pointer-events-none absolute start-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            disabled={disabled}
            className="h-8 ps-8 text-sm"
          />
          {search.loading && (
            <Loader2 className="absolute end-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />
          )}
        </div>

        <div className="max-h-64 overflow-y-auto p-1" aria-live="polite">
          {search.error ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 px-3 py-4 text-xs text-destructive">
              <span>{errorText(search.error)}</span>
              <Button type="button" variant="outline" size="sm" className="h-7" onClick={search.retry}>
                {t("retry")}
              </Button>
            </div>
          ) : search.tooShort ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">{t("hint", { min: PEOPLE_MIN_CHARS })}</p>
          ) : search.people === null ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">{t("searching")}</p>
          ) : search.people.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">{t("noMatch")}</p>
          ) : (
            <ul>
              {search.people.map((person) => {
                const checkId = `people-${person.id}`;
                return (
                  <li key={person.id}>
                    <label
                      htmlFor={checkId}
                      className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/60"
                    >
                      <Checkbox
                        id={checkId}
                        checked={picked.has(person.id)}
                        disabled={disabled}
                        onCheckedChange={() =>
                          onChange(togglePerson(selected, { id: person.id, name: person.name, email: person.email }))
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm" dir="auto">
                          {person.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground" dir="ltr">
                          {person.email}
                          {person.stores?.length > 0 && <> · {person.stores.join(", ")}</>}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
