"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { AtSign, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { describeAnnouncementError } from "@/lib/announcements/errors";
import { useMentionSearch } from "@/lib/hooks/use-mention-search";
import type { AnnouncementMention } from "@/types/announcement.types";

/**
 * The @ picker, shared by the comment box (a textarea) and the announcement
 * editor (Tiptap). The host tells it what is being typed after `@` (or null
 * when the caret is not in a mention), forwards its key presses, and inserts
 * the person it picks. Focus never leaves the host: the list is driven by
 * ↑ ↓ Enter / Tab and Esc from the host's own keydown.
 */
export function useMentionPicker({
  onPick,
  enabled = true,
}: {
  onPick: (mention: AnnouncementMention) => void;
  enabled?: boolean;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const search = useMentionSearch(enabled ? query : null);
  const open = enabled && query !== null;

  // A new list starts on its first row.
  useEffect(() => setActive(0), [search.results]);

  const update = useCallback((next: string | null) => {
    setQuery((current) => (current === next ? current : next));
  }, []);
  const close = useCallback(() => setQuery(null), []);

  const pick = useCallback(
    (mention: AnnouncementMention) => {
      setQuery(null);
      onPick(mention);
    },
    [onPick],
  );

  /** Returns true when the key was the picker's (the host must then stop). */
  const handleKeyDown = useCallback(
    (event: KeyboardEvent | globalThis.KeyboardEvent): boolean => {
      if (!open) return false;
      const count = search.results.length;
      switch (event.key) {
        case "ArrowDown":
          if (!count) return false;
          event.preventDefault();
          setActive((i) => (i + 1) % count);
          return true;
        case "ArrowUp":
          if (!count) return false;
          event.preventDefault();
          setActive((i) => (i - 1 + count) % count);
          return true;
        case "Enter":
        case "Tab":
          if (!count || search.status !== "ready") return false;
          event.preventDefault();
          pick(search.results[Math.min(active, count - 1)]);
          return true;
        case "Escape":
          event.preventDefault();
          event.stopPropagation();
          setQuery(null);
          return true;
        default:
          return false;
      }
    },
    [open, search.results, search.status, active, pick],
  );

  return { open, query, search, active, setActive, update, close, pick, handleKeyDown };
}

export type MentionPicker = ReturnType<typeof useMentionPicker>;

/**
 * The list, in a popover anchored to the host (a box, or the caret through a
 * virtual anchor). It never takes focus.
 */
export function MentionSuggestions({
  picker,
  anchor,
  virtualAnchor,
  side = "top",
  children,
}: {
  picker: MentionPicker;
  /** What the popover hangs from (the comment box)… */
  anchor?: ReactNode;
  /** …or a rectangle (the caret in the editor). */
  virtualAnchor?: RefObject<{ getBoundingClientRect: () => DOMRect }>;
  side?: "top" | "bottom";
  children?: ReactNode;
}) {
  const t = useTranslations("announcements.mentions");
  const tAll = useTranslations("announcements");
  const listId = useId();
  const { open, search, active, setActive, pick, close } = picker;
  // While the popover fades out (query null) it keeps showing what it showed.
  const lastQuery = useRef<string | null>(null);
  if (picker.query !== null) lastQuery.current = picker.query;
  const query = picker.query ?? lastQuery.current;

  const body = useMemo(() => {
    if (!query?.trim()) return <p className="px-3 py-2 text-xs text-muted-foreground">{t("typeName")}</p>;
    if (search.status === "error" && search.error) {
      return (
        <p role="alert" className="px-3 py-2 text-xs break-words text-destructive">
          {search.error.kind === "forbidden" ? t("forbidden") : describeAnnouncementError(search.error, tAll)}
        </p>
      );
    }
    if (search.status === "loading" && search.results.length === 0) {
      return (
        <p className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          {t("searching")}
        </p>
      );
    }
    if (search.status === "ready" && search.results.length === 0) {
      return <p className="px-3 py-2 text-xs text-muted-foreground">{t("noMatch", { query: query.trim() })}</p>;
    }
    return (
      <ul id={listId} role="listbox" aria-label={t("label")} className="max-h-56 overflow-y-auto overscroll-contain py-1">
        {search.results.map((person, index) => (
          <li
            key={person.id}
            id={`${listId}-${person.id}`}
            role="option"
            aria-selected={index === active}
            // Keep the focus (and the caret) in the host.
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => pick(person)}
            className={cn(
              "flex min-w-0 cursor-pointer items-center gap-2 px-3 py-1.5 text-sm",
              index === active ? "bg-accent text-accent-foreground" : "hover:bg-muted",
            )}
          >
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold uppercase"
            >
              {person.name.trim().charAt(0) || "?"}
            </span>
            <span className="min-w-0 truncate">{person.name}</span>
          </li>
        ))}
      </ul>
    );
  }, [query, search, active, listId, pick, setActive, t, tAll]);

  return (
    <Popover open={open} onOpenChange={(next) => !next && close()}>
      {virtualAnchor ? <PopoverAnchor virtualRef={virtualAnchor} /> : <PopoverAnchor asChild>{anchor}</PopoverAnchor>}
      {children}
      <PopoverContent
        side={side}
        align="start"
        sideOffset={6}
        collisionPadding={12}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        className="w-64 p-0"
      >
        <div className="flex items-center gap-1.5 border-b px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
          <AtSign className="size-3" aria-hidden />
          {t("title")}
        </div>
        {body}
      </PopoverContent>
    </Popover>
  );
}
