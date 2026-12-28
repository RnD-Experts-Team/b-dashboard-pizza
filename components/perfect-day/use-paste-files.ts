"use client";

import { useEffect, useRef, type RefObject } from "react";

/** Whether a file is one the `accept` list of a file input takes, e.g. "image/*,application/pdf". */
const isAccepted = (file: File, accept: string): boolean =>
  accept.split(",").some((type) => (type.endsWith("/*") ? file.type.startsWith(type.slice(0, -1)) : file.type === type));

const isTyping = (element: Element | null): boolean =>
  element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || (element instanceof HTMLElement && element.isContentEditable);

interface PasteFilesOptions {
  /** The same list as the file input next to it. */
  accept: string;
  /** Nothing can be added at all. */
  disabled?: boolean;
  /** A save is out: what is pasted meanwhile waits for it, then goes in. */
  locked?: boolean;
  onFiles: (files: File[]) => void;
  /** Ctrl+V over the area with nothing in the clipboard that fits. */
  onNothing: () => void;
}

/**
 * Ctrl+V while the mouse is over the area (or the focus is inside it) adds the copied files, with no click first.
 * Text pasted into a field elsewhere stays with that field.
 */
export function usePasteFiles<T extends HTMLElement>(options: PasteFilesOptions): RefObject<T | null> {
  const areaRef = useRef<T>(null);
  const latest = useRef(options);
  const waiting = useRef<File[]>([]);
  const { locked, disabled } = options;

  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    if (locked || waiting.current.length === 0) return;
    const files = waiting.current;
    waiting.current = [];
    latest.current.onFiles(files);
  }, [locked]);

  useEffect(() => {
    if (disabled) return;
    const onPaste = (event: ClipboardEvent) => {
      const area = areaRef.current;
      if (!area || !(area.matches(":hover") || area.contains(document.activeElement))) return;
      const typing = isTyping(document.activeElement);
      // Cells copied from a sheet carry a picture of themselves too: in a field, their text is what is meant.
      if (typing && event.clipboardData?.getData("text/plain")) return;
      const files = Array.from(event.clipboardData?.files ?? []).filter((file) => isAccepted(file, latest.current.accept));
      if (files.length === 0) {
        if (!typing) latest.current.onNothing();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (latest.current.locked) waiting.current.push(...files);
      else latest.current.onFiles(files);
    };
    document.addEventListener("paste", onPaste, true);
    return () => document.removeEventListener("paste", onPaste, true);
  }, [disabled]);

  return areaRef;
}
