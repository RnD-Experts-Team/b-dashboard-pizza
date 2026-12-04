"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface SearchableSelectOption<TValue extends string | number = string> {
  value: TValue;
  label: string;
  hint?: string;
  /**
   * Renders greyed and unclickable but STILL LISTED and still findable by
   * typing. The point of a disabled option is to show WHY it cannot be picked
   * — filtering it out instead just reads as "the app lost that record".
   */
  disabled?: boolean;
}

interface SearchableSelectProps<TValue extends string | number = string> {
  options: SearchableSelectOption<TValue>[];
  value: TValue | "" | undefined;
  onChange: (value: TValue) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
  /**
   * Extra classes for the dropdown panel — e.g. a z-index override when the
   * select lives inside a dialog stacked above the default z-50 layer.
   */
  contentClassName?: string;
  icon?: React.ReactNode;
  /** The trigger's id, so a `<Label htmlFor>` names it. */
  id?: string;
  /** The trigger's accessible name when no visible label points at it. */
  ariaLabel?: string;
}

/**
 * Single-select combobox: a Popover-backed trigger with a searchable,
 * scrollable option list. The single-select counterpart to `MultiSelect` —
 * same visual language (search row, checkable rows, scroll body) for
 * consistency across every picker in the app.
 */
export function SearchableSelect<TValue extends string | number = string>({
  options,
  value,
  onChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyText = "No results.",
  disabled,
  loading,
  className,
  contentClassName,
  icon,
  id,
  ariaLabel,
}: SearchableSelectProps<TValue>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.hint ? o.hint.toLowerCase().includes(q) : false)
    );
  }, [options, query]);

  const selected = options.find((o) => o.value === value);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled || loading}
          className={cn(
            "h-9 w-full justify-between gap-1.5 text-sm font-normal",
            !selected && "text-muted-foreground",
            className
          )}
        >
          <span className="flex items-center gap-1.5 truncate">
            {icon}
            <span className="truncate">
              {loading ? "Loading…" : selected ? selected.label : placeholder}
            </span>
          </span>
          <ChevronsUpDown className="ms-auto h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={cn("w-[var(--radix-popover-trigger-width)] min-w-52 p-0", contentClassName)}
        align="start"
      >
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-7 border-0 p-0 text-sm shadow-none focus-visible:ring-0"
            autoFocus
          />
        </div>
        {/* Fixed 240px, deliberately not configurable — that one number IS the
            "fixed height" every dropdown in the app now shares.
            onWheel: without it, scrolling past the end of this list chains to a
            scrolling parent (a payment dialog is max-h-[90vh] overflow-y-auto),
            which moves the trigger this popover is anchored to. House style —
            shared/multi-select.tsx does the same. */}
        <div
          className="max-h-[240px] overflow-y-auto p-1"
          onWheel={(e) => e.stopPropagation()}
        >
          {filtered.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              {emptyText}
            </p>
          ) : (
            filtered.map((option) => {
              const isSelected = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={option.disabled}
                  aria-disabled={option.disabled}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm transition-colors",
                    option.disabled
                      ? "cursor-not-allowed opacity-50"
                      : "hover:bg-accent hover:text-accent-foreground",
                    isSelected && "bg-accent/60"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input"
                    )}
                  >
                    {isSelected && <Check className="h-3 w-3" />}
                  </span>
                  <span className="flex-1 truncate">{option.label}</span>
                  {option.hint && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {option.hint}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
