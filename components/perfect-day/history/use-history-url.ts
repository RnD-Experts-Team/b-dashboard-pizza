"use client";

import { useCallback, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { defaultRange, type DateRange } from "@/lib/perfect-day/history";
import { isIsoDate, todayIso } from "@/lib/perfect-day/dates";

/** The History tab's state that belongs in the URL: the range and the open task (`?tab=history` stays). */
export interface HistoryUrl {
  from: string;
  to: string;
  taskId: number | null;
  setRange: (range: Partial<DateRange>) => void;
  setTask: (id: number | null) => void;
}

export function useHistoryUrl(): HistoryUrl {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [defaults] = useState(() => defaultRange(todayIso()));

  const rawFrom = params.get("from");
  const rawTo = params.get("to");
  const rawTask = Number(params.get("task"));

  const update = useCallback(
    (change: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      Object.entries(change).forEach(([key, value]) => (value === null ? next.delete(key) : next.set(key, value)));
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const setRange = useCallback((range: Partial<DateRange>) => update({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}) }), [update]);
  const setTask = useCallback((id: number | null) => update({ task: id === null ? null : String(id) }), [update]);

  return {
    from: isIsoDate(rawFrom) ? rawFrom : defaults.from,
    to: isIsoDate(rawTo) ? rawTo : defaults.to,
    taskId: Number.isInteger(rawTask) && rawTask > 0 ? rawTask : null,
    setRange,
    setTask,
  };
}
