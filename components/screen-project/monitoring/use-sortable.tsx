"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { TH } from "@/components/maintenance-tickets/analytics/analytics-sections";
import { cn } from "@/lib/utils";

/**
 * Click-to-sort for the report's tables: numbers start highest first, text
 * columns (`textKeys`) A to Z; clicking the active column reverses it.
 */
export function useSortable<T, K extends keyof T & string>(rows: T[], initial: K, textKeys: K[]) {
  const [sort, setSort] = useState<{ key: K; desc: boolean }>({ key: initial, desc: !textKeys.includes(initial) });
  const sorted = useMemo(() => {
    const get = (r: T) => {
      const v = r[sort.key];
      return typeof v === "string" ? v.toLowerCase() : (v ?? "");
    };
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      const c = x < y ? -1 : Number(x > y);
      return sort.desc ? -c : c;
    });
  }, [rows, sort]);

  const head = (key: K, label: string, className?: string) => {
    const active = sort.key === key;
    const direction = sort.desc ? { Icon: ArrowDown, aria: "descending" as const } : { Icon: ArrowUp, aria: "ascending" as const };
    const { Icon, aria } = active ? direction : { Icon: ArrowUpDown, aria: "none" as const };
    return (
      <th className={cn(TH, className)} aria-sort={aria}>
        <button
          type="button"
          onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : !textKeys.includes(key) }))}
          className={cn("inline-flex cursor-pointer items-center gap-1 hover:text-foreground", active && "text-foreground")}
        >
          {label}
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </th>
    );
  };

  return { rows: sorted, head };
}
