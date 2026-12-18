"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface Props {
  /** The roles picked, in the order they were picked. */
  roles: string[];
  /** The roles to offer; the picked ones are always offered too, even when the roles list does not return them. */
  options: readonly string[];
  /** The roles list is still loading. */
  loading?: boolean;
  onChange: (roles: string[]) => void;
  /** Each chip gets a remove button (Details); off for a summary that is edited from the picker only (Types). */
  removable?: boolean;
  /** The words of the link that opens the picker, for example "Add role" or "Change". */
  triggerLabel: string;
  /** The accessible name of the picker and of its search box. */
  title: string;
  /** Shown beside the link while nothing is picked, for example "no one". */
  emptyText?: string;
  /** The footer line of the picker while nothing is picked. */
  noneChosenText: string;
}

/** The role list with `role` added or taken out, keeping the order it was picked in. */
const toggledRole = (roles: string[], role: string): string[] => (roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role]);

/** Role chips with an optional remove button each, and a link that opens a small searchable checkbox list. */
export function RoleChipsPicker({ roles, options, loading = false, onChange, removable = false, triggerLabel, title, emptyText, noneChosenText }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const names = useMemo(() => [...new Set([...options, ...roles])].sort((a, b) => a.localeCompare(b)), [options, roles]);
  const needle = query.trim().toLowerCase();
  const shown = names.filter((name) => name.toLowerCase().includes(needle));
  const emptyList = loading && names.length === 0 ? t("rolePicker.loading") : t("rolePicker.noMatch");

  const setOpenState = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {roles.map((role) => (
        <span
          key={role}
          className={`inline-flex h-6 items-center gap-1 rounded-full bg-primary/10 text-xs font-medium text-primary dark:bg-primary/20 ${removable ? "ps-2.5 pe-1" : "px-2.5"}`}
        >
          {role}
          {removable && (
            <button
              type="button"
              aria-label={t("rolePicker.remove", { role })}
              className="flex rounded-full p-0.5 hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => onChange(roles.filter((r) => r !== role))}
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          )}
        </span>
      ))}
      {roles.length === 0 && emptyText && <span className="text-muted-foreground">{emptyText}</span>}

      <Popover open={open} onOpenChange={setOpenState}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="rounded-sm text-xs font-semibold text-primary underline underline-offset-2 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {triggerLabel}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label={title} className="flex w-64 flex-col gap-1.5 p-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("rolePicker.search")}
            aria-label={title}
            className="h-7 px-2 text-xs md:text-xs"
          />
          <div className="flex max-h-44 flex-col overflow-y-auto">
            {shown.length === 0 && <p className="px-1 py-2 text-xs text-muted-foreground">{emptyList}</p>}
            {shown.map((name) => (
              <label key={name} className="flex cursor-pointer items-center gap-2 rounded-sm px-1 py-1 text-xs hover:bg-accent">
                <Checkbox checked={roles.includes(name)} onCheckedChange={() => onChange(toggledRole(roles, name))} className="size-3.5 rounded-sm" />
                {name}
              </label>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">{roles.length === 0 ? noneChosenText : t("rolePicker.chosen", { count: roles.length })}</span>
            <Button type="button" size="sm" className="h-6 px-3 text-xs" onClick={() => setOpenState(false)}>
              {t("rolePicker.done")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
