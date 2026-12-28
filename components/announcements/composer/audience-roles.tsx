"use client";

import { useId, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ROLES_MAX, compareNames, toggleName } from "@/lib/announcements/audience";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useAudienceRoles, useAudienceStores } from "@/lib/hooks/use-audience-options";
import type { AnnouncementError } from "@/lib/announcements/errors";

/** From this many rows a list gets a search box. */
const SEARCH_FROM = 8;

interface PickRow {
  value: string;
  label: string;
  /** Under the label (the store number next to its name). */
  hint?: string;
  /** How many people; null = not known (the list has not come yet). */
  count: number | null;
  /** Ticked, but the server's list no longer has it: nobody holds it there now. */
  gone?: boolean;
}

function PickList({
  rows,
  selected,
  onToggle,
  label,
  searchLabel,
  goneLabel,
  disabled,
  maxReached,
  peopleLabel,
  removeLabel,
  invalid,
}: {
  rows: PickRow[];
  selected: readonly string[];
  onToggle: (value: string) => void;
  label: string;
  searchLabel: string;
  goneLabel: string;
  disabled: boolean;
  /** No more can be ticked (a ticked row can still be unticked). */
  maxReached: boolean;
  peopleLabel: (count: number) => string;
  removeLabel: (name: string) => string;
  invalid: boolean;
}) {
  const uid = useId();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? rows.filter((r) => r.label.toLowerCase().includes(needle) || r.value.toLowerCase().includes(needle))
    : rows;
  // What is ticked, always in view: in a long list the ticked rows can be scrolled out of sight.
  const ticked = rows.filter((r) => selected.includes(r.value));

  return (
    <div className="space-y-2">
      {ticked.length > 0 && (
        <ul className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto overscroll-contain">
          {ticked.map((row) => (
            <li
              key={row.value}
              className={cn(
                "flex min-w-0 max-w-full items-center gap-1 rounded-full border bg-muted/50 py-0.5 ps-2.5 pe-0.5 text-xs",
                row.gone && "border-dashed text-muted-foreground",
              )}
            >
              <span className="min-w-0 truncate">{row.label}</span>
              <button
                type="button"
                disabled={disabled}
                aria-label={removeLabel(row.label)}
                onClick={() => onToggle(row.value)}
                className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
              >
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {rows.length > SEARCH_FROM && (
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchLabel}
            aria-label={searchLabel}
            autoComplete="off"
            disabled={disabled}
            className="h-8 ps-8 text-sm"
          />
        </div>
      )}
      <ul
        role="group"
        aria-label={label}
        className={cn(
          "max-h-52 divide-y overflow-y-auto overscroll-contain rounded-lg border",
          invalid && "border-destructive/60",
        )}
      >
        {shown.length === 0 ? (
          <li className="px-3 py-2 text-xs text-muted-foreground">—</li>
        ) : (
          shown.map((row, index) => {
            const checked = selected.includes(row.value);
            const rowId = `${uid}-${index}`;
            const blocked = disabled || (maxReached && !checked);
            return (
              <li key={row.value}>
                <label
                  htmlFor={rowId}
                  className={cn(
                    "flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-muted/60",
                    blocked && "cursor-not-allowed opacity-60 hover:bg-transparent",
                  )}
                >
                  <Checkbox
                    id={rowId}
                    checked={checked}
                    disabled={blocked}
                    onCheckedChange={() => onToggle(row.value)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{row.label}</span>
                    {(row.hint || row.gone) && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {row.gone ? goneLabel : row.hint}
                      </span>
                    )}
                  </span>
                  {row.count !== null && (
                    <span
                      className="shrink-0 text-xs text-muted-foreground tabular-nums"
                      title={peopleLabel(row.count)}
                    >
                      {row.count}
                      <span className="sr-only"> {peopleLabel(row.count)}</span>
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

function ListSkeleton() {
  return (
    <div className="space-y-px overflow-hidden rounded-lg border" aria-hidden>
      {[0, 1, 2, 3].map((n) => (
        <Skeleton key={n} className="h-8 w-full rounded-none" />
      ))}
    </div>
  );
}

function LoadError({
  error,
  forbiddenText,
  fallbackText,
  retryLabel,
  onRetry,
}: {
  error: AnnouncementError | null;
  forbiddenText: string;
  fallbackText: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  const forbidden = error?.kind === "forbidden";
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" role="alert">
      <span className="text-destructive">{forbidden ? forbiddenText : fallbackText}</span>
      {!forbidden && (
        <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5" onClick={onRetry}>
          <RefreshCw className="size-3" aria-hidden />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}

export interface AudienceRolesProps {
  roles: string[];
  storeIds: string[];
  onChange: (patch: { roles?: string[]; storeIds?: string[] }) => void;
  disabled?: boolean;
  /** The audience has an error (our check or the server's): the lists are outlined. */
  invalid?: boolean;
}

/**
 * "By role" in the composer: tick 1–20 roles (each with how many people hold it right
 * now), then optionally some stores (the stores where those roles are held, reloaded when
 * the ticked roles change); no store ticked = all stores. The server follows the roles
 * live, so nothing here lists people. Whatever is ticked stays visible even if the
 * server's list no longer has it ("no one has this role now"): the picker never changes
 * the audience behind the admin's back.
 */
export function AudienceRoles({ roles, storeIds, onChange, disabled = false, invalid = false }: AudienceRolesProps) {
  const t = useTranslations("announcements.composer.audience");

  const rolesLoad = useAudienceRoles(true, t("rolesError"));
  const storesLoad = useAudienceStores(roles, true, t("storesError"));
  const overview = useAuthStore((s) => s.overviewStores);
  const storeNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of overview ?? []) if (s.storeId) map.set(s.storeId, s.name);
    return map;
  }, [overview]);

  const peopleLabel = (count: number) => t("peopleCount", { count });
  const removeLabel = (name: string) => t("remove", { name });

  const roleRows = useMemo<PickRow[]>(() => {
    const known = rolesLoad.status === "ready";
    const rows: PickRow[] = rolesLoad.roles.map((r) => ({ value: r.name, label: r.name, count: r.users_count }));
    for (const name of roles) {
      if (!rows.some((r) => r.value === name)) rows.push({ value: name, label: name, count: known ? 0 : null, gone: known });
    }
    return rows.sort((a, b) => compareNames(a.label, b.label));
  }, [rolesLoad.roles, rolesLoad.status, roles]);

  const storeRows = useMemo<PickRow[]>(() => {
    const known = storesLoad.status === "ready";
    const make = (id: string, count: number | null, gone = false): PickRow => {
      const name = storeNames.get(id);
      return { value: id, label: name ?? id, hint: name ? id : undefined, count, gone };
    };
    const rows = storesLoad.stores.map((s) => make(s.id, s.users_count));
    for (const id of storeIds) {
      if (!rows.some((r) => r.value === id)) rows.push(make(id, known ? 0 : null, known));
    }
    return rows.sort((a, b) => compareNames(a.label, b.label));
  }, [storesLoad.stores, storesLoad.status, storeIds, storeNames]);

  const rolesBusy = rolesLoad.status === "loading" && rolesLoad.roles.length === 0;
  const storesBusy = storesLoad.status === "loading" && storesLoad.stores.length === 0 && storeIds.length === 0;
  const maxReached = roles.length >= ROLES_MAX;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t("rolesLabel")}</p>
        <p className="text-xs text-muted-foreground">{t("rolesPickHint", { max: ROLES_MAX })}</p>

        {rolesBusy ? (
          <ListSkeleton />
        ) : rolesLoad.status === "error" && roleRows.length === 0 ? (
          <LoadError
            error={rolesLoad.error}
            forbiddenText={t("rolesForbidden")}
            fallbackText={t("rolesError")}
            retryLabel={t("retry")}
            onRetry={rolesLoad.retry}
          />
        ) : roleRows.length === 0 ? (
          <p className="rounded-lg border px-3 py-2 text-xs text-muted-foreground">{t("rolesEmpty")}</p>
        ) : (
          <PickList
            rows={roleRows}
            selected={roles}
            onToggle={(name) => onChange({ roles: toggleName(roles, name, ROLES_MAX) })}
            label={t("rolesLabel")}
            searchLabel={t("rolesSearch")}
            goneLabel={t("roleGone")}
            disabled={disabled}
            maxReached={maxReached}
            peopleLabel={peopleLabel}
            removeLabel={removeLabel}
            invalid={invalid}
          />
        )}
        {rolesLoad.status === "error" && roleRows.length > 0 && (
          <LoadError
            error={rolesLoad.error}
            forbiddenText={t("rolesForbidden")}
            fallbackText={t("rolesError")}
            retryLabel={t("retry")}
            onRetry={rolesLoad.retry}
          />
        )}
        {maxReached && <p className="text-xs text-muted-foreground">{t("rolesLimit", { max: ROLES_MAX })}</p>}
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-medium">
            {t("storesLabel")}
            <span className="text-xs font-normal text-muted-foreground">{t("storesOptional")}</span>
            {storesLoad.status === "loading" && !storesBusy && (
              <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground" role="status">
                <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
                {t("storesUpdating")}
              </span>
            )}
          </p>
          {storeIds.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              disabled={disabled}
              onClick={() => onChange({ storeIds: [] })}
            >
              <X className="size-3" aria-hidden />
              {t("storesClear")}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("storesHint")}</p>

        {roles.length === 0 && storeIds.length === 0 ? (
          <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
            {t("storesPickRole")}
          </p>
        ) : storesBusy ? (
          <ListSkeleton />
        ) : storesLoad.status === "error" && storeRows.length === 0 ? (
          <LoadError
            error={storesLoad.error}
            forbiddenText={t("rolesForbidden")}
            fallbackText={t("storesError")}
            retryLabel={t("retry")}
            onRetry={storesLoad.retry}
          />
        ) : storeRows.length === 0 ? (
          <p className="rounded-lg border px-3 py-2 text-xs text-muted-foreground">{t("storesEmpty")}</p>
        ) : (
          <PickList
            rows={storeRows}
            selected={storeIds}
            onToggle={(id) => onChange({ storeIds: toggleName(storeIds, id) })}
            label={t("storesLabel")}
            searchLabel={t("storesSearch")}
            goneLabel={t("storeGone")}
            disabled={disabled}
            maxReached={false}
            peopleLabel={peopleLabel}
            removeLabel={removeLabel}
            invalid={false}
          />
        )}
        {storesLoad.status === "error" && storeRows.length > 0 && (
          <LoadError
            error={storesLoad.error}
            forbiddenText={t("rolesForbidden")}
            fallbackText={t("storesError")}
            retryLabel={t("retry")}
            onRetry={storesLoad.retry}
          />
        )}
      </div>

      <p className="text-xs text-muted-foreground tabular-nums">
        {storeIds.length === 0
          ? t("rolesSummaryAll", { roles: roles.length })
          : t("rolesSummaryStores", { roles: roles.length, stores: storeIds.length })}
        {" · "}
        {t("rolesAuthorNote")}
      </p>
    </div>
  );
}
