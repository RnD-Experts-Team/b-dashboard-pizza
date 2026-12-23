"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useKpiErrorText } from "@/lib/hooks/use-kpi-error-text";
import type { KpiError } from "@/lib/kpi/errors";
import { cn } from "@/lib/utils";
import { HeaderButton } from "./header-button";

/**
 * How long the tick stays, and with it the shortest time between two refreshes: the
 * server allows about 20 loads a minute, so pressing again and again asks only once.
 */
const DONE_MS = 3_000;

/** Loads what is on screen again, and keeps showing it meanwhile. `busy`: it is loading already. */
export function RefreshButton({ onRefresh, busy }: { onRefresh: () => Promise<KpiError | null>; busy: boolean }) {
  const t = useTranslations("kpi.refresh");
  const errorText = useKpiErrorText();
  const [state, setState] = useState<"idle" | "asking" | "done">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const spinning = busy || state === "asking";
  const done = state === "done" && !spinning;

  const press = async () => {
    if (spinning || done) return;
    setState("asking");
    const failure = await onRefresh();
    if (failure) {
      setState("idle");
      toast.error(t("failed"), { description: errorText(failure) });
      return;
    }
    setState("done");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), DONE_MS);
  };

  return (
    <HeaderButton
      label={done ? t("done") : t("button")}
      // Not `disabled`: that would drop the keyboard's place on the page.
      aria-disabled={spinning || done}
      aria-busy={spinning}
      data-guide-id="kpi-refresh"
      onClick={() => void press()}
    >
      {done ? (
        <Check className="motion-safe:animate-in motion-safe:zoom-in-50" aria-hidden />
      ) : (
        <RefreshCw className={cn(spinning && "animate-spin")} aria-hidden />
      )}
    </HeaderButton>
  );
}
