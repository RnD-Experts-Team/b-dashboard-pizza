"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Search, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { typeNameKey, type SplitTypes } from "@/lib/calendar/calendar-types";
import { cn } from "@/lib/utils";

/** From this many of the admin's own types on, the list gets a search box (the standard ones alone fit on a screen). */
const SEARCH_FROM = 4;

interface Row {
  key: string;
  label: string;
  /** The type's id; null for "No type" (and for a standard type the server doesn't hold yet, which is `disabled`). */
  id: number | null;
  disabled?: boolean;
  group: "none" | "standard" | "custom";
}

/**
 * The Type field of "Add to the calendar" (user-requested 2026-12-01, replacing a plain Select that could not
 * scroll or search once a super admin had added many types): a button that opens a popover with
 *  - "No type" first, then the STANDARD types, then the admin's OWN types, each under its heading;
 *  - a search box once there are a few own types;
 *  - a list that scrolls on its own (wheel included — the popover is `modal`, because inside the dialog a
 *    non-modal popover's list would not scroll, same as the stores and managers pickers) and never grows past
 *    the room on screen;
 *  - the keyboard: ↑/↓ move, Home/End jump, Enter picks, Esc closes;
 *  - for a super admin, a "Manage types" row at the bottom (`onManage`) — it used to be a link in the label row, which
 *    has no room in the narrow Type column beside Priority and ran into it.
 * A standard type the server doesn't hold yet is listed but greyed out (there is no id to send for it).
 */
export function TypePicker({
  id,
  value,
  onChange,
  split,
  loading = false,
  invalid = false,
  onManage,
}: {
  id: string;
  value: number | null;
  onChange: (typeId: number | null) => void;
  split: SplitTypes;
  loading?: boolean;
  invalid?: boolean;
  /** Opens the types manager. Only passed for a super admin: without it there is no "Manage types" row. */
  onManage?: () => void;
}) {
  const t = useTranslations("calendar.new.fields");
  const tc = useTranslations("calendar.categories");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const rows = useMemo<Row[]>(
    () => [
      { key: "none", label: t("typeNone"), id: null, group: "none" },
      ...split.standard.map((s) => ({
        key: `standard:${s.name}`,
        label: s.key ? tc(s.key) : s.name,
        id: s.type?.id ?? null,
        disabled: !s.type,
        group: "standard" as const,
      })),
      ...split.custom.map((c) => ({ key: `custom:${c.id}`, label: c.name, id: c.id, group: "custom" as const })),
    ],
    [split, t, tc],
  );

  const searchable = split.custom.length >= SEARCH_FROM;
  const q = typeNameKey(query);
  const shown = useMemo(() => (q ? rows.filter((r) => typeNameKey(r.label).includes(q)) : rows), [rows, q]);
  const pickable = useMemo(() => shown.filter((r) => !r.disabled), [shown]);
  const selected = value == null ? rows[0] : (rows.find((r) => r.id === value && r.group !== "none") ?? rows[0]);

  // Keep the highlighted row valid, and in view.
  useEffect(() => {
    if (!open) return;
    if (!active || !pickable.some((r) => r.key === active)) setActive(pickable[0]?.key ?? null);
  }, [open, pickable, active]);
  useEffect(() => {
    if (!open || !active) return;
    listRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(active)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const pick = (row: Row) => {
    if (row.disabled) return;
    onChange(row.id);
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!pickable.length) return;
    const i = pickable.findIndex((r) => r.key === active);
    const move = (to: number) => {
      e.preventDefault();
      setActive(pickable[Math.max(0, Math.min(pickable.length - 1, to))].key);
    };
    if (e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowUp") move(i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(pickable.length - 1);
    else if (e.key === "Enter" && active && !(e.target as HTMLElement).closest("[data-manage]")) {
      // Never reaches a form this picker sits in.
      e.preventDefault();
      e.stopPropagation();
      const row = pickable.find((r) => r.key === active);
      if (row) pick(row);
    }
  };

  const heading = (group: Row["group"]) =>
    group === "standard" ? (split.missing.length ? t("typesStandardMissing", { n: split.missing.length }) : t("typesStandard")) : t("typesCustom");

  return (
    <Popover
      modal
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setQuery("");
          setActive(selected.disabled ? null : selected.key);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-invalid={invalid}
          disabled={loading}
          className={cn("w-full justify-between gap-1.5 font-normal", invalid && "border-destructive")}
        >
          <span dir="auto" className={cn("truncate", !loading && value == null && "text-muted-foreground")}>
            {loading ? t("typesLoading") : selected.label}
          </span>
          <ChevronDown className={cn("size-3.5 shrink-0 opacity-50 transition-transform duration-200", open && "rotate-180")} />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        collisionPadding={16}
        onKeyDown={onKeyDown}
        // Focus goes to the search box, or to the list itself when there is none (so the arrow keys work at once).
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (inputRef.current ?? listRef.current)?.focus();
        }}
        className="flex w-(--radix-popover-trigger-width) min-w-56 flex-col overflow-hidden p-0"
      >
        {searchable && (
          <label className="relative block shrink-0 border-b p-2">
            <span className="sr-only">{t("typesSearch")}</span>
            <Search className="pointer-events-none absolute start-4.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={inputRef}
              type="search"
              autoComplete="off"
              value={query}
              placeholder={t("typesSearch")}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 w-full rounded-md border bg-background pe-2.5 ps-8 text-sm shadow-xs outline-none transition-[color,box-shadow,border-color] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
        )}

        {/* Only the list gives way when there is little room. */}
        <div
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          aria-label={t("category")}
          className="max-h-[min(18rem,calc(var(--radix-popover-content-available-height)-7rem))] min-h-0 flex-1 overflow-y-auto overscroll-contain p-1 outline-none"
        >
          {shown.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t("typesNoMatch", { q: query.trim() })}</p>
          ) : (
            shown.map((r, i) => {
              const on = r.group === "none" ? value == null : r.id === value;
              const first = i === 0 || shown[i - 1].group !== r.group;
              return (
                <div key={r.key}>
                  {first && r.group !== "none" && (
                    <p className={cn("px-2 pb-1 text-[11px] font-medium text-muted-foreground", i > 0 ? "mt-1 border-t pt-2" : "pt-1")}>{heading(r.group)}</p>
                  )}
                  <button
                    type="button"
                    role="option"
                    tabIndex={-1}
                    data-row={r.key}
                    aria-selected={on}
                    aria-disabled={r.disabled || undefined}
                    onClick={() => pick(r)}
                    onMouseMove={() => !r.disabled && active !== r.key && setActive(r.key)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none transition-colors duration-100",
                      r.disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer",
                      active === r.key && !r.disabled && "bg-accent",
                      r.group === "none" && "text-muted-foreground",
                      on && "font-medium",
                    )}
                  >
                    <span dir="auto" className="min-w-0 flex-1 truncate">
                      {r.label}
                    </span>
                    {on && <Check className="size-4 shrink-0" aria-hidden />}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {onManage && (
          <div className="shrink-0 border-t p-1">
            <button
              type="button"
              data-manage=""
              onClick={() => {
                setOpen(false);
                onManage();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm text-muted-foreground outline-none transition-colors duration-100 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Settings2 className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t("typesManage")}</span>
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
