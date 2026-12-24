"use client";

import { useLayoutEffect } from "react";
import { scrollParentOf } from "../scroll-parent";

const ITEMS = "[data-build]";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
/** A piece builds once it is this far inside the bottom edge, so the move is seen. */
const REVEAL_INSET_PX = 24;
/** Pieces that arrive together follow each other by this much, up to a limit so a long list never drags. */
const STEP_MS = 45;
const MAX_STEPS = 10;
const BUILD_MS = 420;
const SPRING = "cubic-bezier(0.2, 1.1, 0.35, 1)";

const FROM: Record<string, Keyframe> = {
  card: { opacity: 0, transform: "translateY(26px) scale(0.97)" },
  row: { opacity: 0, transform: "translateY(18px) scale(0.95)" },
};

function build(item: HTMLElement, order: number): void {
  const from = FROM[item.dataset.build ?? ""] ?? FROM.row;
  item.animate([from, { opacity: 1, transform: "none" }], {
    duration: BUILD_MS,
    delay: Math.min(order, MAX_STEPS) * STEP_MS,
    easing: SPRING,
    fill: "backwards",
  });
}

/**
 * The list builds itself: what is on screen when `active` turns on rises piece by piece, and what is
 * further down builds when it is scrolled to. Pieces are the elements marked `data-build` ("card" or "row").
 * Only pieces known to be below the edge are ever hidden, so nothing can be left invisible on screen;
 * rows a refresh adds in view simply appear. Off for people who asked for less motion.
 */
export function useBuildIn(root: HTMLElement | null, active: boolean): void {
  useLayoutEffect(() => {
    const scroller = active ? scrollParentOf(root) : null;
    if (!root || !scroller || window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;

    const waiting = new Set<HTMLElement>();
    const show = (item: HTMLElement) => {
      item.style.opacity = "";
      waiting.delete(item);
    };
    const seen = new IntersectionObserver(
      (entries) =>
        entries
          .filter((entry) => entry.isIntersecting)
          .forEach((entry, order) => {
            const item = entry.target as HTMLElement;
            seen.unobserve(item);
            show(item);
            build(item, order);
          }),
      { root: scroller, rootMargin: `0px 0px -${REVEAL_INSET_PX}px 0px` },
    );

    /** Hides what is below the edge until it is scrolled to; `cascade` also builds what is on screen now. */
    const take = (items: HTMLElement[], cascade: boolean) => {
      const box = scroller.getBoundingClientRect();
      const placed = items.map((item) => ({ item, rect: item.getBoundingClientRect() })).filter(({ rect }) => rect.height > 0);
      const below = placed.filter(({ rect }) => rect.top >= box.bottom - REVEAL_INSET_PX);
      below.forEach(({ item }) => {
        item.style.opacity = "0";
        waiting.add(item);
        seen.observe(item);
      });
      if (cascade) placed.filter((piece) => !below.includes(piece) && piece.rect.bottom > box.top).forEach(({ item }, order) => build(item, order));
    };
    take([...root.querySelectorAll<HTMLElement>(ITEMS)], true);

    // Rows that come later: "Show all", an opened bundle, a refresh.
    const added = new MutationObserver((changes) => {
      const items = changes
        .flatMap((change) => [...change.addedNodes])
        .filter((node): node is HTMLElement => node instanceof HTMLElement)
        .flatMap((el) => [...(el.matches(ITEMS) ? [el] : []), ...el.querySelectorAll<HTMLElement>(ITEMS)]);
      if (items.length > 0) take([...new Set(items)], false);
    });
    added.observe(root, { childList: true, subtree: true });

    return () => {
      added.disconnect();
      seen.disconnect();
      waiting.forEach(show);
    };
  }, [root, active]);
}
