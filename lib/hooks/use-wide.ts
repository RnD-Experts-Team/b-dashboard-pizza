"use client";

import { useCallback, useState } from "react";

/**
 * Whether an element has at least `minWidth` pixels, for a choice CSS can't make
 * (a panel beside the list, or a sheet over it). It watches the element and not
 * the window, because the sidebar opens and closes. `null` until measured.
 */
export function useWide(minWidth: number): [(node: HTMLElement | null) => (() => void) | void, boolean | null] {
  const [wide, setWide] = useState<boolean | null>(null);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      const measure = () => setWide(node.getBoundingClientRect().width >= minWidth);
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    },
    [minWidth],
  );
  return [ref, wide];
}
