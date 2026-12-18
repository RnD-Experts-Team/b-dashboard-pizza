"use client";

import { useEffect, useState } from "react";

const SPLIT_QUERY = "(min-width: 1024px)";
const BOTTOM_GAP_PX = 16;

/**
 * Keeps the right pane inside the window: its height is the room from where it starts on screen
 * to the bottom, before and after the page scrolls (the shell scrolls `<main>`, not the window,
 * hence the capturing scroll listener). Below the split width the pane is not sticky and has no limit.
 */
export function usePaneFit(el: HTMLDivElement | null): number | undefined {
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!el) return undefined;
    const split = window.matchMedia(SPLIT_QUERY);
    const fit = () => setMaxHeight(split.matches ? Math.max(0, Math.round(window.innerHeight - el.getBoundingClientRect().top - BOTTOM_GAP_PX)) : undefined);
    fit();
    window.addEventListener("scroll", fit, { capture: true, passive: true });
    window.addEventListener("resize", fit);
    split.addEventListener("change", fit);
    return () => {
      window.removeEventListener("scroll", fit, { capture: true });
      window.removeEventListener("resize", fit);
      split.removeEventListener("change", fit);
    };
  }, [el]);
  return maxHeight;
}
