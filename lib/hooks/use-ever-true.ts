"use client";

import { useState } from "react";

/**
 * `false` until `value` has been true once, then `true` for good. Used to mount
 * a lazily loaded dialog only after it was first opened (so its code is not
 * downloaded for people who never open it) while keeping it mounted afterwards,
 * so the close animation and its state survive.
 */
export function useEverTrue(value: boolean): boolean {
  const [seen, setSeen] = useState(value);
  if (value && !seen) setSeen(true);
  return seen || value;
}
