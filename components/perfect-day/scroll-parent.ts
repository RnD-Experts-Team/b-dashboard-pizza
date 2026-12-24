/** `overflow-y` values of an element that scrolls. */
const SCROLLING = ["auto", "scroll"];

/** The nearest ancestor that scrolls vertically (the panel's body around the stacked board). */
export function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  if (!el) return null;
  return SCROLLING.includes(getComputedStyle(el).overflowY) ? el : scrollParentOf(el.parentElement);
}
