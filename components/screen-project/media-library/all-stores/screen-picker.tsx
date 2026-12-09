"use client";

import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { LibraryStore } from "@/types/screen-media-library.types";

interface ScreenPickerProps {
  stores: LibraryStore[] | null;
  isLoading: boolean;
  failed: boolean;
  storeLabel: (storeNumber: string) => string;
  selected: Set<number>;
  onChange: (next: Set<number>) => void;
}

/** A screen name ("Make line") across every store shown, with its station ids. */
function screensByName(stores: LibraryStore[]): Array<{ name: string; ids: number[] }> {
  const all = stores.flatMap((s) => s.stations);
  const names = [...new Set(all.map((st) => st.name))].sort((a, b) => a.localeCompare(b));
  return names.map((name) => ({ name, ids: all.filter((st) => st.name === name).map((st) => st.id) }));
}

/**
 * Which screens of the chosen stores get the file: by name across every store at once
 * ("Make line" everywhere), or one by one under each store.
 */
export function ScreenPicker({ stores, isLoading, failed, storeLabel, selected, onChange }: ScreenPickerProps) {
  const t = useTranslations("screenMediaLibrary");

  if (isLoading && !stores) {
    return (
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        {t("loadingScreens")}
      </p>
    );
  }
  if (failed) return <p className="text-xs text-destructive">{t("screensLoadError")}</p>;

  const allIds = (stores ?? []).flatMap((s) => s.stations.map((st) => st.id));
  if (!stores || allIds.length === 0) return <p className="text-xs text-muted-foreground">{t("noScreens")}</p>;

  const setMany = (ids: number[], on: boolean) => {
    const next = new Set(selected);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    onChange(next);
  };
  const state = (ids: number[]): boolean | "indeterminate" => {
    const count = ids.filter((id) => selected.has(id)).length;
    if (count === 0) return false;
    return count === ids.length ? true : "indeterminate";
  };

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium tabular-nums text-muted-foreground">
          {t("screensChosen", { chosen: allIds.filter((id) => selected.has(id)).length, total: allIds.length })}
        </span>
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onChange(new Set(allIds))}>
            {t("selectAllScreens")}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onChange(new Set())}>
            {t("clearScreens")}
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("sameScreenEverywhere")}</p>
        <div className="flex flex-wrap gap-2">
          {screensByName(stores).map(({ name, ids }) => (
            <label
              key={name}
              className="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1 text-sm hover:bg-muted/60"
            >
              <Checkbox checked={state(ids)} onCheckedChange={(c) => setMany(ids, c === true)} />
              <span>{name}</span>
              <span className="text-xs tabular-nums text-muted-foreground">{ids.length}</span>
            </label>
          ))}
        </div>
      </div>

      <div
        className="max-h-64 space-y-2 overflow-y-auto overscroll-contain border-t pt-2"
        onWheel={(e) => e.stopPropagation()}
      >
        {stores.map((store) => {
          const ids = store.stations.map((st) => st.id);
          return (
            <div key={store.store_number} className="space-y-1">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <Checkbox checked={state(ids)} disabled={ids.length === 0} onCheckedChange={(c) => setMany(ids, c === true)} />
                <span className="truncate">{storeLabel(store.store_number)}</span>
              </label>
              <div className="flex flex-wrap gap-x-4 gap-y-1 ps-6">
                {store.stations.map((st) => (
                  <label key={st.id} className={cn("flex cursor-pointer items-center gap-1.5 text-sm", !selected.has(st.id) && "text-muted-foreground")}>
                    <Checkbox checked={selected.has(st.id)} onCheckedChange={(c) => setMany([st.id], c === true)} />
                    {st.name}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
