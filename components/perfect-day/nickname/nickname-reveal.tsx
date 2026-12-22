"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { Nickname } from "@/lib/perfect-day/nickname";
import { cn } from "@/lib/utils";
import { NicknameArt } from "./nickname-art";
import { NICKNAME_LOOK } from "./nickname-look";
import styles from "./nickname.module.css";

/** How long it stays unless the pointer or the keyboard is on it. */
const STAY_MS = 6_000;
/** The length of `card-out`. */
const LEAVE_MS = 280;
const RAYS = 12;
const FULL_TURN = 360;
const CONFETTI = 28;
const CONFETTI_COLORS = ["bg-rose-500", "bg-amber-400", "bg-emerald-500", "bg-sky-500", "bg-violet-500", "bg-orange-500"];
/** Spreads the pieces evenly without looking like a ring. */
const GOLDEN_ANGLE = 137.5;

interface Piece {
  color: string;
  style: CSSProperties;
}

/** The confetti: thrown out from the badge in every direction, near and far. Same throw every time. */
function confettiPieces(): Piece[] {
  return Array.from({ length: CONFETTI }, (_, i) => {
    const angle = (i * GOLDEN_ANGLE * Math.PI) / (FULL_TURN / 2);
    const reach = 130 + (i % 5) * 34;
    return {
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length] ?? "",
      style: {
        "--x": `${Math.round(Math.cos(angle) * reach)}px`,
        "--y": `${Math.round(Math.sin(angle) * reach) - 50}px`,
        "--turn": `${180 + i * 25}deg`,
        "--delay": `${450 + (i % 6) * 45}ms`,
      } as CSSProperties,
    };
  });
}

const PIECES = confettiPieces();

export interface NicknameRevealProps {
  name: Nickname;
  /** What the line and the counts say. */
  late: number;
  done: number;
  total: number;
  /** Opens the oldest late task; left out when nothing is late. */
  onOpenLate?: () => void;
  onDismiss: () => void;
}

/**
 * The nickname in front of the user: a card in the middle of the screen, over everything, that
 * leaves by itself. Only the card takes clicks, so the page behind it stays usable; it never
 * takes the focus away from what is being typed.
 */
export function NicknameReveal({ name, late, done, total, onOpenLate, onDismiss }: NicknameRevealProps) {
  const t = useTranslations("perfectDay.nickname");
  const [leaving, setLeaving] = useState(false);
  const [held, setHeld] = useState(false);
  const look = NICKNAME_LOOK[name];

  useEffect(() => {
    if (held || leaving) return undefined;
    const id = setTimeout(() => setLeaving(true), STAY_MS);
    return () => clearTimeout(id);
  }, [held, leaving]);

  useEffect(() => {
    if (!leaving) return undefined;
    const id = setTimeout(onDismiss, LEAVE_MS);
    return () => clearTimeout(id);
  }, [leaving, onDismiss]);

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[10040] grid place-items-center overflow-hidden p-4">
      <div
        role="status"
        data-slot="nickname-reveal"
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
        className={cn(
          "pointer-events-auto relative flex w-full max-w-xs flex-col items-center rounded-3xl border-2 bg-card bg-linear-to-b to-card to-65% px-6 pb-6 pt-7 text-center text-card-foreground shadow-2xl",
          look.card,
          leaving ? styles.leaving : styles.card,
        )}
      >
        <Button type="button" variant="ghost" size="icon" className="absolute end-2 top-2 z-10 size-7 rounded-full" aria-label={t("close")} onClick={() => setLeaving(true)}>
          <X className="size-4" aria-hidden="true" />
        </Button>
        <div className="relative grid size-40 place-items-center">
          <svg viewBox="-100 -100 200 200" aria-hidden="true" className={cn("absolute -inset-6 size-52 fill-current", look.rays, styles.rays)}>
            {Array.from({ length: RAYS }, (_, i) => (
              <path key={i} d="M0 0L-11 -96H11z" transform={`rotate(${(i * FULL_TURN) / RAYS})`} />
            ))}
          </svg>
          <NicknameArt name={name} live className={cn("relative size-36", styles.badge)} />
          {look.party &&
            PIECES.map((piece, i) => <i key={i} aria-hidden="true" style={piece.style} className={cn("absolute h-3 w-1.5 rounded-[2px]", piece.color, styles.confetti)} />)}
        </div>
        <p className={cn("mt-3 font-heading text-2xl font-bold leading-tight", look.title, styles.name)}>{t(`names.${name}`)}</p>
        <p className={cn("mt-1 text-sm", styles.line)}>{t(`lines.${name}`, { late })}</p>
        <div className={cn("mt-3 flex flex-col items-center gap-3", styles.foot)}>
          <p className="text-xs tabular-nums text-muted-foreground">{t("counts", { done, total, late })}</p>
          {onOpenLate && (
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                onOpenLate();
                onDismiss();
              }}
            >
              <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden="true" />
              {t("openLate")}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
