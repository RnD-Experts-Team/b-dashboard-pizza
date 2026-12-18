"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronsUpDown, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuthStore } from "@/lib/auth/auth.store";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The store multi-select of the keys form (search, select-all, chips),      */
/*  reading "All stores" as every store ticked. Values are store NUMBERS      */
/*  (03795-00012), never numeric ids.                                         */
/* ────────────────────────────────────────────────────────────────────────── */

export interface StoreOption {
  /** Store number. */
  id: string;
  name: string;
}

/** The stores the caller can see (the head sees them all), as number + name. */
export function useStoreOptions(): StoreOption[] {
  const overviewStores = useAuthStore((s) => s.overviewStores);
  return useMemo(
    () =>
      (overviewStores ?? [])
        .filter((s) => s.isActive !== false)
        .map((s) => ({ id: s.storeId ?? s.id, name: s.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [overviewStores],
  );
}

interface Props {
  stores: StoreOption[];
  value: string[];
  onChange: (storeIds: string[]) => void;
  disabled?: boolean;
  /** Show at most this many store chips and "+N more" for the rest (the list above holds them all). */
  maxChips?: number;
}

export function StoreMultiSelect({ stores, value, onChange, disabled, maxChips }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const [search, setSearch] = useState("");

  const allIds = useMemo(() => stores.map((s) => s.id), [stores]);
  const isAll = allIds.length > 0 && allIds.every((id) => value.includes(id));

  const query = search.trim().toLowerCase();
  const visible = stores.filter((s) => s.name.toLowerCase().includes(query) || s.id.toLowerCase().includes(query));
  const visibleIds = visible.map((s) => s.id);
  const visibleSelected = visibleIds.filter((id) => value.includes(id));
  const allVisibleSelected = visible.length > 0 && visibleSelected.length === visible.length;
  const someVisibleSelected = visibleSelected.length > 0 && !allVisibleSelected;
  const matchingState: boolean | "indeterminate" = someVisibleSelected ? "indeterminate" : allVisibleSelected;

  const setVisible = (checked: boolean) => {
    if (checked) onChange(Array.from(new Set([...value, ...visibleIds])));
    else onChange(value.filter((id) => !visibleIds.includes(id)));
  };

  const toggle = (id: string, checked: boolean) => {
    onChange(checked ? [...value, id] : value.filter((x) => x !== id));
  };

  const label = (() => {
    if (value.length === 0) return t("stores.placeholder");
    if (isAll) return t("stores.all");
    return t("stores.selected", { count: value.length });
  })();

  return (
    <div className="space-y-2">
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" role="combobox" disabled={disabled} className="w-full justify-between font-normal">
            {label}
            <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-2" align="start">
          <Input
            placeholder={t("stores.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="mb-2 h-8 text-sm"
          />
          {!query && (
            <label className="mb-1 flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-accent">
              <Checkbox checked={isAll} onCheckedChange={(c) => onChange(c === true ? allIds : [])} />
              <span className="flex-1 text-sm font-medium">{t("stores.all")}</span>
              <span className="text-xs text-muted-foreground">{stores.length}</span>
            </label>
          )}
          {query && visible.length > 0 && (
            <label className="mb-1 flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-accent">
              <Checkbox
                checked={matchingState}
                onCheckedChange={(c) => setVisible(c === true)}
              />
              <span className="flex-1 text-sm font-medium">{t("stores.selectMatching", { count: visible.length })}</span>
            </label>
          )}
          <div className="max-h-52 space-y-1 overflow-y-auto border-t border-border/50 pt-1">
            {visible.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-accent">
                <Checkbox checked={value.includes(s.id)} onCheckedChange={(c) => toggle(s.id, c === true)} />
                <span className="flex-1 text-sm">{s.name}</span>
                <span className="text-xs text-muted-foreground">({s.id})</span>
              </label>
            ))}
            {visible.length === 0 && <p className="px-2 py-4 text-center text-xs text-muted-foreground">{t("stores.noMatch")}</p>}
          </div>
          {value.length > 0 && (
            <div className="mt-2 border-t pt-2">
              <Button type="button" variant="ghost" size="sm" className="h-7 w-full text-xs text-muted-foreground" onClick={() => onChange([])}>
                {t("stores.clear")}
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>

      {isAll && (
        <Badge variant="secondary" className="gap-1 pe-1">
          {t("stores.all")}
          <button type="button" className="rounded-sm opacity-70 hover:opacity-100" onClick={() => onChange([])}>
            <X className="h-3 w-3" />
            <span className="sr-only">{t("stores.clear")}</span>
          </button>
        </Badge>
      )}
      {!isAll && value.length > 0 && (
        <div className="flex max-h-24 flex-wrap items-center gap-1 overflow-y-auto">
          {value.slice(0, maxChips ?? value.length).map((id) => {
            const name = stores.find((s) => s.id === id)?.name ?? id;
            return (
              <Badge key={id} variant="secondary" className="gap-1 pe-1">
                {name}
                <button type="button" className="rounded-sm opacity-70 hover:opacity-100" onClick={() => toggle(id, false)}>
                  <X className="h-3 w-3" />
                  <span className="sr-only">{t("stores.remove", { name })}</span>
                </button>
              </Badge>
            );
          })}
          {maxChips !== undefined && value.length > maxChips && (
            <span className="text-xs text-muted-foreground">{t("stores.more", { count: value.length - maxChips })}</span>
          )}
        </div>
      )}
    </div>
  );
}
