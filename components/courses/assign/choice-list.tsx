"use client";

import { useId, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

export interface Choice {
  id: string;
  label: string;
  /** Small muted text after the label (a store number, a count). */
  hint?: string;
}

interface ChoiceListProps {
  items: Choice[];
  selected: string[];
  onChange: (next: string[]) => void;
  /** Accessible name of the whole list. */
  label: string;
  searchPlaceholder: string;
  disabled?: boolean;
  /** The search box shows from this many items. */
  searchFrom?: number;
  invalid?: boolean;
  className?: string;
}

/**
 * A searchable list of checkboxes: the picker the assign screen uses for stores
 * and roles. The list scrolls on its own (the page never grows with it), "Select
 * all" acts on what the search currently shows, and the count says how many are
 * picked in total.
 */
export function ChoiceList({
  items,
  selected,
  onChange,
  label,
  searchPlaceholder,
  disabled,
  searchFrom = 8,
  invalid,
  className,
}: ChoiceListProps) {
  const t = useTranslations("courses.assign.list");
  const [query, setQuery] = useState("");
  const id = useId();

  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () => (q ? items.filter((i) => `${i.label} ${i.hint ?? ""}`.toLowerCase().includes(q)) : items),
    [items, q],
  );
  const picked = useMemo(() => new Set(selected), [selected]);
  const visibleIds = visible.map((i) => i.id);
  const allVisiblePicked = visibleIds.length > 0 && visibleIds.every((v) => picked.has(v));

  const toggle = (value: string) =>
    onChange(picked.has(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  const toggleVisible = () =>
    onChange(
      allVisiblePicked
        ? selected.filter((v) => !visibleIds.includes(v))
        : [...selected, ...visibleIds.filter((v) => !picked.has(v))],
    );

  return (
    <div
      role="group"
      aria-label={label}
      className={cn("rounded-lg border bg-card", invalid && "border-destructive/50", className)}
    >
      {items.length >= searchFrom && (
        <div className="relative border-b p-2">
          <Search className="pointer-events-none absolute start-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            disabled={disabled}
            className="h-8 ps-8 pe-8 text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("clearSearch")}
              className="absolute end-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs text-muted-foreground">
        <span className="tabular-nums" aria-live="polite">
          {t("selected", { count: selected.length, total: items.length })}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            disabled={disabled || visible.length === 0}
            onClick={toggleVisible}
          >
            {allVisiblePicked ? t("deselectShown") : q ? t("selectShown") : t("selectAll")}
          </Button>
          {selected.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              disabled={disabled}
              onClick={() => onChange([])}
            >
              {t("clear")}
            </Button>
          )}
        </div>
      </div>

      <ul className="max-h-64 overflow-y-auto p-1">
        {visible.length === 0 ? (
          <li className="px-3 py-6 text-center text-xs text-muted-foreground">{t("noMatch")}</li>
        ) : (
          visible.map((item) => {
            const checkId = `${id}-${item.id}`;
            return (
              <li key={item.id}>
                <label
                  htmlFor={checkId}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60",
                    disabled && "cursor-not-allowed opacity-60",
                  )}
                >
                  <Checkbox
                    id={checkId}
                    checked={picked.has(item.id)}
                    disabled={disabled}
                    onCheckedChange={() => toggle(item.id)}
                  />
                  <span className="min-w-0 flex-1 truncate" dir="auto">
                    {item.label}
                  </span>
                  {item.hint && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{item.hint}</span>}
                </label>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
