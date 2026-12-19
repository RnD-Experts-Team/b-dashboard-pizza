"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Megaphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { accentOf } from "@/lib/announcements/colors";
import { arrivalProgress, arrivalStep, formatCountdown, postponeArrival } from "@/lib/announcements/arrival";
import { useAnnouncementArrivalStore } from "@/lib/store/announcement-arrival.store";
import { useAnnouncementStore } from "@/lib/store/announcement.store";
import { AccentFrame } from "../display/accent-frame";

const TICK_MS = 500;
/** A tab throttled in the background counts as one tick, not the whole gap. */
const MAX_STEP_MS = TICK_MS * 2;
/**
 * Back after this long hidden (sleep, a frozen or long-background tab): the
 * socket may have missed notifications, so the unseen list is asked once.
 * Shorter switches (alt+tab) send nothing.
 */
const CATCH_UP_AFTER_HIDDEN_MS = 5 * 60_000;

/**
 * The heads-up before a new announcement opens for someone already in the
 * dashboard (rules: `lib/announcements/arrival.ts`). A small card in the
 * bottom inline-end corner, in the announcement's colour, with a countdown
 * bar and "Open now", shown from the moment the announcement arrives until the
 * popup opens. It can't be closed: the announcement is coming either way.
 * Under the notification toasts (10035), over the PiP / Drive Thru layers and
 * over open dialogs (clickable there too: a modal turns body pointer events off).
 */
export function AnnouncementArrivalNotice() {
  const t = useTranslations("announcements.arrival");
  const reduceMotion = useReducedMotion();
  const arrival = useAnnouncementArrivalStore((s) => s.arrival);
  const setArrival = useAnnouncementArrivalStore((s) => s.setArrival);
  const catchUp = useAnnouncementArrivalStore((s) => s.catchUp);
  const loadUnseen = useAnnouncementStore((s) => s.loadUnseen);
  const [now, setNow] = useState(() => Date.now());

  const active = arrival !== null;

  // The clock, only while something is waiting. Coming back to the tab ticks at
  // once, so a throttled background timer never delays the heads-up.
  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    const tick = () => {
      const at = Date.now();
      const step = Math.min(at - last, MAX_STEP_MS);
      last = at;
      setNow(at);
      const current = useAnnouncementArrivalStore.getState().arrival;
      if (!current) return;
      const next = arrivalStep(current, at, document.visibilityState === "visible");
      if (next.kind === "headsUp") {
        setArrival({ ...current, headsUpShownMs: current.headsUpShownMs + step });
      } else if (next.kind === "postpone") {
        setArrival(postponeArrival(current, next.dueAt, at));
      } else if (next.kind === "open") {
        setArrival(null);
        void loadUnseen();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    const timer = window.setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, setArrival, loadUnseen]);

  // Back after a long time hidden: notifications sent meanwhile may never have arrived.
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        hiddenAt ??= Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away >= CATCH_UP_AFTER_HIDDEN_MS) void catchUp();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [catchUp]);

  const step = arrival ? arrivalStep(arrival, now, true) : null;
  const showing = step?.kind === "headsUp" || step?.kind === "postpone";

  const accent = useMemo(
    () => accentOf({ color_start: arrival?.colorStart ?? null, color_end: arrival?.colorEnd ?? null }),
    [arrival?.colorStart, arrival?.colorEnd],
  );

  const openNow = () => {
    setArrival(null);
    void loadUnseen();
  };

  if (typeof document === "undefined") return null;

  const msLeft = step?.kind === "headsUp" ? step.msLeft : step?.kind === "postpone" ? step.dueAt - now : 0;
  const progress = arrival ? arrivalProgress(arrival, now) : 0;
  const more = arrival ? arrival.ids.length - 1 : 0;

  return createPortal(
    <AnimatePresence>
      {showing && arrival && (
        <motion.div
          key="arrival"
          role="status"
          aria-live="polite"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
          transition={{ duration: reduceMotion ? 0.15 : 0.35, ease: "easeOut" }}
          className="fixed end-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] pointer-events-auto z-[10034] w-[min(22rem,calc(100vw-2rem))]"
        >
          <AccentFrame accent={accent} animated rounded="rounded-xl" innerClassName="bg-card shadow-lg">
            <div className="flex items-start gap-3 p-3">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Megaphone className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">{t("label")}</p>
                <p className="truncate text-sm font-semibold">{arrival.title}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t("opensIn", { time: formatCountdown(msLeft) })}
                  {more > 0 ? ` · ${t("more", { count: more })}` : ""}
                </p>
              </div>
              <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={openNow}>
                {t("openNow")}
              </Button>
            </div>
            <div className="h-1 w-full bg-muted" aria-hidden>
              <div
                className="h-full bg-primary transition-[width] duration-500 ease-linear motion-reduce:transition-none"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          </AccentFrame>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
