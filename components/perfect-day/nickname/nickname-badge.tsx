"use client";

import { useTranslations } from "next-intl";
import type { Nickname } from "@/lib/perfect-day/nickname";
import { cn } from "@/lib/utils";
import { NicknameArt } from "./nickname-art";
import { NICKNAME_LOOK } from "./nickname-look";
import styles from "./nickname.module.css";

/** Where it rests: the page's day card, or the small card of the panels. */
const SIZE = {
  md: { tile: "size-16 rounded-2xl", art: "size-14", name: "text-lg", line: "text-xs" },
  sm: { tile: "size-10 rounded-xl", art: "size-9", name: "text-[13px]", line: "text-[11px]" },
} as const;

export interface NicknameBadgeProps {
  name: Nickname;
  late: number;
  /** Shows it in front again. */
  onReveal: () => void;
  size?: keyof typeof SIZE;
}

/** The nickname at rest: its picture, its name and its line. A click plays it again. */
export function NicknameBadge({ name, late, onReveal, size = "md" }: NicknameBadgeProps) {
  const t = useTranslations("perfectDay.nickname");
  const look = NICKNAME_LOOK[name];
  const sizes = SIZE[size];
  return (
    <button
      type="button"
      data-slot="nickname-badge"
      onClick={onReveal}
      className="group flex w-full min-w-0 items-center gap-2.5 rounded-xl text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span key={name} data-nickname-tile="" className={cn("grid shrink-0 place-items-center", sizes.tile, look.tile, styles.settle)}>
        <NicknameArt name={name} className={cn("transition-transform duration-200 group-hover:scale-110 motion-reduce:transition-none", sizes.art)} />
      </span>
      <span className="min-w-0">
        <span className={cn("block font-heading font-bold leading-tight", sizes.name, look.title)}>{t(`names.${name}`)}</span>
        <span className={cn("block leading-snug text-muted-foreground", sizes.line)}>{t(`lines.${name}`, { late })}</span>
      </span>
    </button>
  );
}
