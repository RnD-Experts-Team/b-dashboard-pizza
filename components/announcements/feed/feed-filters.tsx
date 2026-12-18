"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** `ALL_TYPES_FILTER`, or a type key (see `typeKeyOf`: a known type, or `custom:` + the type's text lower-cased). */
export type TypeFilter = string;

/** One choice of the type filter, with how many posts of it the feed holds. */
export interface TypeOption {
  key: TypeFilter;
  label: string;
  count: number;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Search                                                                    */
/* ────────────────────────────────────────────────────────────────────────── */

export interface FeedSearchProps {
  value: string;
  onChange: (value: string) => void;
  /** A shorter placeholder, for a narrow field. */
  short?: boolean;
  className?: string;
}

/** The search box: a magnifier, the field, and an X that clears it. */
export function FeedSearch({ value, onChange, short = false, className }: FeedSearchProps) {
  const t = useTranslations("announcements.page.search");

  return (
    <div className={cn("relative min-w-0", className)}>
      <Search
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={short ? t("short") : t("placeholder")}
        aria-label={t("label")}
        autoComplete="off"
        enterKeyHint="search"
        className="ps-9 pe-9 [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("clear")}
          className="absolute end-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-hidden"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Type filter                                                               */
/* ────────────────────────────────────────────────────────────────────────── */

export interface TypeFilterProps {
  value: TypeFilter;
  onChange: (value: TypeFilter) => void;
  /** "All" first, the known types, then the other types found in the feed. */
  options: readonly TypeOption[];
  className?: string;
}

/** A dropdown, for the narrow page. */
export function TypeFilterSelect({ value, onChange, options, className }: TypeFilterProps) {
  const t = useTranslations("announcements");

  return (
    <Select value={value} onValueChange={(next) => onChange(next as TypeFilter)}>
      <SelectTrigger aria-label={t("page.type.label")} className={cn("min-w-0", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.key} value={option.key}>
            {option.label} ({option.count})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A list of buttons with counts, for the side panel. */
export function TypeFilterList({ value, onChange, options, className }: TypeFilterProps) {
  const t = useTranslations("announcements");

  return (
    <div
      role="group"
      aria-label={t("page.type.label")}
      className={cn("space-y-0.5", className)}
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={value === option.key}
          onClick={() => onChange(option.key)}
          className={cn(
            "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-hidden motion-reduce:transition-none",
            value === option.key
              ? "bg-secondary font-medium text-secondary-foreground"
              : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
          )}
        >
          <span className="min-w-0 truncate">{option.label}</span>
          <span className="text-xs tabular-nums">{option.count}</span>
        </button>
      ))}
    </div>
  );
}
