"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Loader2, RotateCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { KPI_TONE } from "./kpi-ui";

/**
 * The app's selection field (search bar, check boxes, a list of fixed height that
 * scrolls on its own), translated and sized for touch.
 *
 * `modal` on purpose: these open inside dialogs, whose scroll lock would otherwise
 * stop the wheel and the finger from scrolling a portaled list.
 */
export interface KpiOption {
  value: string;
  label: string;
  /** Small text at the end of the row, also found by the search. */
  hint?: string;
  disabled?: boolean;
}

interface CommonProps {
  options: readonly KpiOption[];
  placeholder: string;
  searchPlaceholder: string;
  id?: string;
  ariaLabel?: string;
  describedBy?: string;
  invalid?: boolean;
  disabled?: boolean;
  /** The options are still being asked for. */
  loading?: boolean;
  /** The options could not be loaded: say so in the list, with a way to try again. */
  failed?: { message: string; onRetry: () => void } | null;
  className?: string;
  /** Replaces the usual field, for a trigger that looks like something else. */
  trigger?: ReactNode;
  align?: "start" | "center" | "end";
}

const matches = (option: KpiOption, query: string) =>
  option.label.toLowerCase().includes(query) || (option.hint?.toLowerCase().includes(query) ?? false);

function PickerPanel({
  options,
  isOn,
  onPick,
  multiple,
  searchPlaceholder,
  failed,
  header,
}: Pick<CommonProps, "options" | "searchPlaceholder" | "failed"> & {
  isOn: (value: string) => boolean;
  onPick: (option: KpiOption) => void;
  multiple: boolean;
  header?: ReactNode;
}) {
  const t = useTranslations("kpi.picker");
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((option) => matches(option, q)) : options;
  }, [options, query]);

  const move = (to: number) => {
    const index = Math.max(0, Math.min(visible.length - 1, to));
    setActive(index);
    listRef.current?.children[index]?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || visible.length === 0) return;
    if (event.key === "ArrowDown") move(active + 1);
    else if (event.key === "ArrowUp") move(active - 1);
    else if (event.key === "Enter") {
      const option = visible[active] ?? (visible.length === 1 ? visible[0] : undefined);
      if (option && !option.disabled) onPick(option);
    } else return;
    event.preventDefault();
  };

  return (
    <>
      {header}
      <div className="flex shrink-0 items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          type="text"
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label={searchPlaceholder}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
          placeholder={searchPlaceholder}
          // 16px on phones: anything smaller makes iOS zoom the page.
          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
        />
      </div>
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-multiselectable={multiple || undefined}
        // Fixed height, whatever the search leaves; it only gives way on a very short screen.
        className="h-60 min-h-24 shrink overflow-y-auto overscroll-contain p-1"
        onWheel={(event) => event.stopPropagation()}
      >
        {visible.map((option, index) => {
          const on = isOn(option.value);
          return (
            <button
              key={option.value}
              id={`${listId}-${index}`}
              type="button"
              role="option"
              aria-selected={on}
              tabIndex={-1}
              disabled={option.disabled}
              onClick={() => onPick(option)}
              onPointerMove={() => index !== active && setActive(index)}
              className={cn(
                "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-sm transition-colors sm:min-h-10",
                index === active && "bg-accent text-accent-foreground",
                option.disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-4.5 shrink-0 place-items-center rounded border transition-colors duration-150",
                  on ? "border-primary bg-primary text-primary-foreground" : "border-foreground/30",
                )}
              >
                <Check className={cn("size-3 transition-[opacity,scale] duration-150", on ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">{option.label}</span>
              {option.hint && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{option.hint}</span>}
            </button>
          );
        })}
        {visible.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center text-sm text-muted-foreground">
            <p className="wrap-anywhere">{failed ? failed.message : options.length === 0 ? t("empty") : t("noMatch", { query: query.trim() })}</p>
            {failed && (
              <Button type="button" variant="outline" size="sm" onClick={failed.onRetry}>
                <RotateCw aria-hidden />
                {t("tryAgain")}
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** The field itself, and the popover both pickers share. */
function PickerFrame({
  open,
  onOpenChange,
  label,
  empty,
  children,
  ...props
}: Omit<CommonProps, "options" | "searchPlaceholder" | "placeholder"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  empty: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("kpi.picker");
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <Popover modal open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        {props.trigger ?? (
          <Button
            type="button"
            variant="outline"
            id={props.id}
            aria-haspopup="listbox"
            aria-label={props.ariaLabel ? `${props.ariaLabel}: ${label}` : undefined}
            aria-invalid={props.invalid || undefined}
            aria-describedby={props.describedBy}
            disabled={props.disabled || props.loading}
            className={cn(
              "h-11 w-full min-w-0 shrink justify-between gap-2 rounded-lg bg-card px-3 text-sm font-normal",
              empty && "text-muted-foreground",
              props.invalid && "border-destructive",
              props.className,
            )}
          >
            <span className="min-w-0 flex-1 truncate text-start">{props.loading ? t("loading") : label}</span>
            {props.loading ? (
              <Loader2 className="size-4 shrink-0 animate-spin opacity-60" aria-hidden />
            ) : (
              <ChevronDown className={cn("size-4 shrink-0 opacity-60 transition-transform duration-200", open && "rotate-180")} aria-hidden />
            )}
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        align={props.align ?? "start"}
        collisionPadding={12}
        // On touch the keyboard would cover the list before anyone has seen it.
        onOpenAutoFocus={(event) => {
          if (!window.matchMedia("(pointer: coarse)").matches) return;
          event.preventDefault();
          contentRef.current?.focus();
        }}
        className={cn(
          "flex max-h-(--radix-popover-content-available-height) w-[max(var(--radix-popover-trigger-width),18rem)] flex-col overflow-hidden rounded-lg p-0",
          KPI_TONE,
        )}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function KpiSelect({ value, onChange, ...props }: CommonProps & { value: string | null; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const selected = props.options.find((option) => option.value === value);
  return (
    <PickerFrame {...props} open={open} onOpenChange={setOpen} label={selected?.label ?? props.placeholder} empty={!selected}>
      <PickerPanel
        options={props.options}
        searchPlaceholder={props.searchPlaceholder}
        failed={props.failed}
        multiple={false}
        isOn={(option) => option === value}
        onPick={(option) => {
          onChange(option.value);
          setOpen(false);
        }}
      />
    </PickerFrame>
  );
}

export function KpiMultiSelect({ value, onChange, ...props }: CommonProps & { value: readonly string[]; onChange: (value: string[]) => void }) {
  const t = useTranslations("kpi.picker");
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState<readonly string[]>([]);
  const on = new Set(value);

  // Whoever was picked when the list opened comes first; the order then holds still while ticking.
  const options = useMemo(() => {
    const top = new Set(first);
    return top.size === 0 ? props.options : [...props.options].sort((a, b) => Number(top.has(b.value)) - Number(top.has(a.value)));
  }, [props.options, first]);

  const names = props.options.filter((option) => on.has(option.value)).map((option) => option.label);
  const label = names.length === 0 ? props.placeholder : names.length <= 2 ? names.join(", ") : t("count", { count: names.length });

  return (
    <PickerFrame
      {...props}
      open={open}
      onOpenChange={(next) => {
        if (next) setFirst(value);
        setOpen(next);
      }}
      label={label}
      empty={names.length === 0}
    >
      <PickerPanel
        options={options}
        searchPlaceholder={props.searchPlaceholder}
        failed={props.failed}
        multiple
        isOn={(option) => on.has(option)}
        onPick={(option) => onChange(on.has(option.value) ? value.filter((v) => v !== option.value) : [...value, option.value])}
        header={
          <div className="flex min-h-11 shrink-0 items-center justify-between gap-2 border-b px-3 text-[13px]">
            <span className="font-medium tabular-nums">{t("count", { count: value.length })}</span>
            <Button type="button" variant="ghost" size="sm" className="-me-2" disabled={value.length === 0} onClick={() => onChange([])}>
              {t("clear")}
            </Button>
          </div>
        }
      />
      <div className="shrink-0 border-t p-2">
        <Button type="button" className="h-10 w-full rounded-md" onClick={() => setOpen(false)}>
          {t("done")}
        </Button>
      </div>
    </PickerFrame>
  );
}
