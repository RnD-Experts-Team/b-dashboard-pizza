import type { Nickname } from "@/lib/perfect-day/nickname";

interface NicknameLook {
  /** The tile behind the small badge. */
  tile: string;
  /** The reveal card: its wash, edge and the colour of the name. */
  card: string;
  title: string;
  /** The turning rays behind the big badge. */
  rays: string;
  /** Confetti falls for this one. */
  party: boolean;
}

/** Each nickname's colours, light and dark. The drawings carry their own paint (nickname-art.tsx). */
export const NICKNAME_LOOK: Record<Nickname, NicknameLook> = {
  legend: {
    tile: "bg-amber-300/60 dark:bg-amber-400/25",
    card: "border-amber-400 from-amber-200 dark:border-amber-400/60 dark:from-amber-900",
    title: "text-amber-700 dark:text-amber-300",
    rays: "text-amber-400/50 dark:text-amber-300/25",
    party: true,
  },
  rockstar: {
    tile: "bg-violet-300/60 dark:bg-violet-400/25",
    card: "border-violet-400 from-violet-200 dark:border-violet-400/60 dark:from-violet-900",
    title: "text-violet-700 dark:text-violet-300",
    rays: "text-violet-400/50 dark:text-violet-300/25",
    party: true,
  },
  onFire: {
    tile: "bg-orange-300/60 dark:bg-orange-400/25",
    card: "border-orange-400 from-orange-200 dark:border-orange-400/60 dark:from-orange-900",
    title: "text-orange-700 dark:text-orange-300",
    rays: "text-orange-400/50 dark:text-orange-300/25",
    party: false,
  },
  smooth: {
    tile: "bg-teal-300/60 dark:bg-teal-400/25",
    card: "border-teal-400 from-teal-200 dark:border-teal-400/60 dark:from-teal-900",
    title: "text-teal-700 dark:text-teal-300",
    rays: "text-teal-400/50 dark:text-teal-300/25",
    party: false,
  },
  comeback: {
    tile: "bg-sky-300/60 dark:bg-sky-400/25",
    card: "border-sky-400 from-sky-200 dark:border-sky-400/60 dark:from-sky-900",
    title: "text-sky-700 dark:text-sky-300",
    rays: "text-sky-400/50 dark:text-sky-300/25",
    party: true,
  },
  turtle: {
    tile: "bg-lime-300/60 dark:bg-lime-400/25",
    card: "border-lime-500 from-lime-200 dark:border-lime-400/60 dark:from-lime-900",
    title: "text-lime-700 dark:text-lime-300",
    rays: "text-lime-500/40 dark:text-lime-300/20",
    party: false,
  },
  snooze: {
    tile: "bg-indigo-300/60 dark:bg-indigo-400/25",
    card: "border-indigo-400 from-indigo-200 dark:border-indigo-400/60 dark:from-indigo-900",
    title: "text-indigo-700 dark:text-indigo-300",
    rays: "text-indigo-400/40 dark:text-indigo-300/20",
    party: false,
  },
  couch: {
    tile: "bg-rose-300/60 dark:bg-rose-400/25",
    card: "border-rose-400 from-rose-200 dark:border-rose-400/60 dark:from-rose-900",
    title: "text-rose-700 dark:text-rose-300",
    rays: "text-rose-400/40 dark:text-rose-300/20",
    party: false,
  },
  warmingUp: {
    tile: "bg-yellow-200/70 dark:bg-yellow-400/20",
    card: "border-yellow-400 from-yellow-100 dark:border-yellow-400/60 dark:from-yellow-900",
    title: "text-yellow-700 dark:text-yellow-300",
    rays: "text-yellow-400/50 dark:text-yellow-300/20",
    party: false,
  },
};
