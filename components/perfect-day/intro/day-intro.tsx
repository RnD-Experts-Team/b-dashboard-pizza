"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, BellRing, CalendarCheck, Sparkles, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { BoardGroupKey } from "@/lib/perfect-day/groups";
import type { IntroRow, IntroStory } from "@/lib/perfect-day/intro";
import type { Nickname } from "@/lib/perfect-day/nickname";
import { TONES, type Tone } from "@/lib/perfect-day/palette";
import { cn } from "@/lib/utils";
import { NicknameArt } from "../nickname/nickname-art";
import { NICKNAME_LOOK } from "../nickname/nickname-look";
import { CleaningRow, TaskRow } from "../task-row";
import styles from "./intro.module.css";

const RAYS = 12;
const FULL_TURN = 360;
/** The character's flight into its badge. */
const LAND_MS = 520;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const ROW_TONE: Record<BoardGroupKey, Tone> = { late: "late", due: "due", exceptions: "due", approve: "approve", next: "next", later: "quiet", done: "done" };
const HEADLINE: Record<IntroStory["kind"], { icon: LucideIcon; tone: Tone }> = {
  needs: { icon: BellRing, tone: "late" },
  next: { icon: CalendarCheck, tone: "next" },
  clear: { icon: Sparkles, tone: "done" },
};

const centreOf = (box: DOMRect): { x: number; y: number } => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

interface DayIntroProps {
  name: Nickname;
  story: IntroStory;
  late: number;
  now: Date;
  /** The scene is over: the character flies into its badge on the board. */
  landing: boolean;
  /** The list under the scene; the badge the character lands on is in it. */
  board: HTMLElement;
  onLand: () => void;
  onEnd: () => void;
  onOpenTask: (id: number) => void;
}

/**
 * The opening scene of the floating panel: the day's character, its line, then what needs attention,
 * and it lands in its badge as the list builds. It covers the panel's body only: the title, the store
 * picker and the close button above it always work, and "Go to my day" skips it at any moment.
 */
export function DayIntro({ name, story, late, now, landing, board, onLand, onEnd, onOpenTask }: DayIntroProps) {
  const t = useTranslations("perfectDay.intro");
  const tName = useTranslations("perfectDay.nickname");
  const rtl = useLocale() === "ar";
  const heroRef = useRef<HTMLDivElement>(null);
  const stage = board.closest("[data-pd-stage]");
  const look = NICKNAME_LOOK[name];
  const { icon: HeadIcon, tone } = HEADLINE[story.kind];
  const more = story.count - story.rows.length;

  // Runs before the board's own build-in (a parent's effect comes after its child's), so the badge is measured at rest.
  useLayoutEffect(() => {
    if (!landing) return undefined;
    const hero = heroRef.current;
    const badge = board.querySelector<SVGElement>("[data-nickname-tile] svg");
    const still = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const timer = setTimeout(onEnd, LAND_MS);
    if (hero && badge && !still && badge.getBoundingClientRect().width > 0) {
      // Skipped halfway, it leaves from wherever it is.
      const current = getComputedStyle(hero).transform;
      hero.style.animation = "none";
      const from = hero.getBoundingClientRect();
      const to = badge.getBoundingClientRect();
      const [a, b] = [centreOf(from), centreOf(to)];
      hero.animate([{ transform: current }, { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${to.width / from.width})` }], {
        duration: LAND_MS,
        easing: "cubic-bezier(0.5, 0, 0.2, 1)",
        fill: "forwards",
      });
      // One character on screen, not two.
      badge.style.opacity = "0";
    } else {
      // Nowhere to land (a task is open over the list), or less motion: it fades with the rest.
      hero?.animate([{ opacity: 0 }], { duration: LAND_MS / 2, fill: "forwards" });
    }
    return () => {
      clearTimeout(timer);
      if (badge) badge.style.opacity = "";
    };
  }, [landing, board, onEnd]);

  if (!stage) return null;

  const renderRow = ({ group, item }: IntroRow, index: number) => {
    const common = { now, narrow: true, onSelect: () => onOpenTask(item.id) };
    const frame = TONES[ROW_TONE[group]];
    return (
      <li key={item.id} style={{ "--i": index } as CSSProperties} className={cn("overflow-hidden rounded-xl border border-s-2 bg-card shadow-sm", frame.frame, frame.accent, styles.row)}>
        {item.kind === "task" ? <TaskRow task={item.task} needsYourOk={group === "approve"} {...common} /> : <CleaningRow row={item} {...common} />}
      </li>
    );
  };

  return createPortal(
    <section
      aria-label={t("label")}
      data-slot="day-intro"
      style={{ "--dir": rtl ? -1 : 1 } as CSSProperties}
      className={cn("absolute inset-0 z-20 overflow-hidden sm:rounded-b-2xl", styles.stage, landing && cn("pointer-events-none", styles.landing))}
    >
      <div aria-hidden="true" className={cn("absolute inset-0 bg-background bg-linear-to-b to-background to-70%", look.card, styles.fades)} />

      <p aria-hidden="true" className={cn("absolute inset-x-4 text-center font-heading text-3xl font-bold leading-tight", look.title, styles.bigName, landing && "hidden")}>
        {tName(`names.${name}`)}
      </p>

      <div className="relative flex h-full flex-col gap-3 p-4">
        <div className="flex shrink-0 items-center gap-3">
          <div ref={heroRef} className={cn("relative z-10 size-28 shrink-0", styles.hero)}>
            <div aria-hidden="true" className={cn("absolute -inset-5", styles.fades)}>
              <svg viewBox="-100 -100 200 200" className={cn("size-full fill-current", look.rays, styles.rays)}>
                {Array.from({ length: RAYS }, (_, i) => (
                  <path key={i} d="M0 0L-11 -96H11z" transform={`rotate(${(i * FULL_TURN) / RAYS})`} />
                ))}
              </svg>
            </div>
            <NicknameArt name={name} live className="relative size-28" />
          </div>
          <div className={cn("min-w-0 flex-1", styles.fades)}>
            <div role="status" className={cn("rounded-2xl rounded-es-sm border border-border/60 bg-card px-3.5 py-2.5 shadow-sm", styles.bubble)}>
              <p className={cn("font-heading text-lg font-bold leading-tight", look.title)}>{tName(`names.${name}`)}</p>
              <p className="mt-0.5 text-[13px] leading-snug">{tName(`lines.${name}`, { late })}</p>
            </div>
          </div>
        </div>

        <div className={cn("min-h-0 flex-1 overflow-y-auto overflow-x-hidden", styles.fades)}>
          <p className={cn("flex items-center gap-2 font-heading text-[15px] font-semibold", styles.headline)}>
            <HeadIcon className={cn("size-4 shrink-0", TONES[tone].text)} aria-hidden="true" />
            {t(story.kind, { count: story.count })}
          </p>
          {story.rows.length > 0 && <ul className="mt-2 space-y-2">{story.rows.map(renderRow)}</ul>}
          {more > 0 && (
            <p style={{ "--i": story.rows.length } as CSSProperties} className={cn("mt-2 text-center text-xs text-muted-foreground", styles.row)}>
              {t("more", { count: more })}
            </p>
          )}
        </div>

        <div className={cn("shrink-0", styles.fades)}>
          {/* On phones the round floating button rests over the end corner: this button takes the other side. */}
          <div className={cn("flex items-center gap-3 max-sm:flex-row-reverse max-sm:pe-14", styles.footer)}>
            <div aria-hidden="true" className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/10">
              <div className={cn("h-full rounded-full bg-foreground/40", styles.bar)} onAnimationEnd={onLand} />
            </div>
            <Button type="button" size="sm" className="gap-1.5" onClick={onLand}>
              {t("go")}
              <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </section>,
    stage,
  );
}
