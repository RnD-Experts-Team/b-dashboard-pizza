"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Check, Loader2, Pencil, Plus, RotateCw, Search, Tags, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { typeNameKey } from "@/lib/calendar/calendar-types";
import { COURSE_TYPE_NAME_MAX, checkCourseTypeName, normalizeCourseTypeName } from "@/lib/courses/course-types";
import { parseCourseError } from "@/lib/courses/errors";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCourseTypesStore } from "@/lib/store/course-types.store";
import type { CourseType } from "@/types/courses.types";

/** How long an armed bin waits for its second click. */
const ARM_MS = 4000;
/** From this many types on, the list gets a search box. */
const SEARCH_FROM = 6;

/**
 * The course Type list (Meeting, Training, …), managed by whoever may
 * `manage courses`: add, rename inline, delete. Opened from the Manage tab's
 * filter bar and from the type dropdown in the course forms.
 *
 * The dialog never grows past the screen: the heading, the add row and the
 * footer stay put and only the list scrolls. Delete asks nothing in a box: the
 * first click arms the bin (it turns red and says so), the second deletes, and a
 * toast offers Undo (adding the same name again brings the type back, and the
 * courses that used it never lost the name). A name is 1 to 40 characters,
 * unique ignoring case: checked here first, and the server's own answer is shown
 * when it still disagrees.
 */
export function CourseTypesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("courses.types");
  const errorText = useCourseErrorText();
  const { types, status, error, load, add, rename, remove } = useCourseTypesStore();
  const [name, setName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [armed, setArmed] = useState<number | null>(null);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);
  const [query, setQuery] = useState("");
  const [flash, setFlash] = useState<number | null>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Ask again each time it opens: a type may have changed since.
  useEffect(() => {
    if (!open) return;
    void load();
    setName("");
    setAddError(null);
    setEditing(null);
    setArmed(null);
    setRowError(null);
    setQuery("");
    setFlash(null);
  }, [open, load]);

  // A type just added or renamed: bring it into view, light it up for a moment.
  useEffect(() => {
    if (flash == null) return;
    listRef.current?.querySelector<HTMLElement>(`[data-type-id="${flash}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const id = setTimeout(() => setFlash(null), 1800);
    return () => clearTimeout(id);
  }, [flash]);

  const q = typeNameKey(query);
  const searchable = types.length >= SEARCH_FROM;
  const shown = useMemo(
    () => (q && searchable ? types.filter((x) => typeNameKey(x.name).includes(q)) : types),
    [types, q, searchable],
  );

  const problem = (p: ReturnType<typeof checkCourseTypeName>) =>
    p ? t(`errors.${p}`, { n: COURSE_TYPE_NAME_MAX }) : null;

  const submitAdd = async (ev: FormEvent) => {
    ev.preventDefault();
    // A submit bubbles through React portals: it must not reach the course form this opens from.
    ev.stopPropagation();
    const p = problem(checkCourseTypeName(name, types));
    if (p) return setAddError(p);
    setAdding(true);
    setAddError(null);
    try {
      const created = await add(normalizeCourseTypeName(name));
      toast.success(t("added", { name: created.name }));
      setName("");
      setQuery("");
      setFlash(created.id);
      addRef.current?.focus();
    } catch (e) {
      setAddError(errorText(parseCourseError(e)));
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (type: CourseType) => {
    disarm();
    setRowError(null);
    setEditing(type.id);
    setDraft(type.name);
  };

  const submitRename = async (type: CourseType) => {
    const trimmed = normalizeCourseTypeName(draft);
    if (trimmed === type.name) return setEditing(null);
    const p = problem(checkCourseTypeName(draft, types, type.id));
    if (p) return setRowError({ id: type.id, message: p });
    setBusy(type.id);
    setRowError(null);
    try {
      const renamed = await rename(type.id, trimmed);
      toast.success(t("renamed", { name: renamed.name }));
      setEditing(null);
      setFlash(renamed.id);
    } catch (e) {
      const err = parseCourseError(e);
      setRowError({ id: type.id, message: errorText(err) });
      if (err.code === "NOT_FOUND") setEditing(null);
    } finally {
      setBusy(null);
    }
  };

  function disarm() {
    if (armTimer.current) clearTimeout(armTimer.current);
    armTimer.current = null;
    setArmed(null);
  }
  const arm = (type: CourseType) => {
    setEditing(null);
    setRowError(null);
    setArmed(type.id);
    if (armTimer.current) clearTimeout(armTimer.current);
    armTimer.current = setTimeout(() => setArmed((a) => (a === type.id ? null : a)), ARM_MS);
  };
  useEffect(
    () => () => {
      if (armTimer.current) clearTimeout(armTimer.current);
    },
    [],
  );

  /** Undo a delete: adding the same name again brings the type back (the server gives it its old id). */
  const undoDelete = async (type: CourseType) => {
    try {
      const back = await add(type.name);
      toast.success(t("restored", { name: back.name }));
      setFlash(back.id);
    } catch (e) {
      toast.error(errorText(parseCourseError(e)));
    }
  };

  const confirmDelete = async (type: CourseType) => {
    disarm();
    setBusy(type.id);
    setRowError(null);
    try {
      await remove(type.id);
      toast.success(t("deleted", { name: type.name }), {
        description: t("deleteHint"),
        duration: 8000,
        // An open modal dialog turns off pointer events outside it, toasts included.
        style: { pointerEvents: "auto" },
        action: { label: t("undo"), onClick: () => void undoDelete(type) },
      });
    } catch (e) {
      setRowError({ id: type.id, message: errorText(parseCourseError(e)) });
    } finally {
      setBusy(null);
    }
  };

  const iconButton = "size-8 shrink-0 text-muted-foreground hover:text-foreground";
  const loaded = status !== "loading" && !(status === "error" && !types.length);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[min(36rem,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-lg"
        // A toast sits outside the dialog: clicking its Undo must not close the manager.
        onInteractOutside={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.("[data-sonner-toast]")) e.preventDefault();
        }}
        // Escape closes an open rename or delete question first, and only then the dialog.
        onEscapeKeyDown={(e) => {
          if (editing != null || armed != null) {
            e.preventDefault();
            setEditing(null);
            disarm();
            setRowError(null);
          }
        }}
      >
        <DialogHeader className="shrink-0 space-y-1 border-b px-5 py-3 pe-10 text-start">
          <DialogTitle className="font-heading font-semibold">{t("title")}</DialogTitle>
          <DialogDescription className="text-xs">{t("description")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submitAdd} noValidate className="shrink-0 space-y-1.5 border-b px-5 py-3">
          <div className="flex items-center gap-2">
            <Input
              ref={addRef}
              dir="auto"
              value={name}
              maxLength={COURSE_TYPE_NAME_MAX + 10}
              placeholder={t("addPlaceholder")}
              aria-label={t("addLabel")}
              aria-invalid={!!addError}
              onChange={(e) => {
                setName(e.target.value);
                setAddError(null);
              }}
            />
            <Button type="submit" size="sm" disabled={adding || !name.trim()} className="shrink-0">
              {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              {t("add")}
            </Button>
          </div>
          {addError ? (
            <p role="alert" className="text-xs text-destructive">
              {addError}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">{t("addHint", { n: COURSE_TYPE_NAME_MAX })}</p>
          )}
        </form>

        <div className="flex min-h-0 flex-1 flex-col">
          {loaded && searchable && (
            <div className="shrink-0 px-5 pb-1 pt-3">
              <label className="relative block">
                <span className="sr-only">{t("searchLabel")}</span>
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  autoComplete="off"
                  value={query}
                  placeholder={t("searchPlaceholder")}
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-8 ps-8 [&::-webkit-search-cancel-button]:hidden"
                />
              </label>
            </div>
          )}

          <div ref={listRef} className="min-h-28 flex-1 overflow-y-auto overscroll-contain px-3 py-2" aria-busy={status === "loading"}>
            {status === "loading" ? (
              <p className="flex items-center justify-center gap-2 px-3 py-10 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                {t("loading")}
              </p>
            ) : status === "error" && !types.length ? (
              <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
                <p className="text-sm text-muted-foreground">{error ? errorText(error) : t("loadFailed")}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                  <RotateCw className="size-3.5" />
                  {t("retry")}
                </Button>
              </div>
            ) : types.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Tags className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">{t("emptyTitle")}</p>
                <p className="text-xs text-muted-foreground">{t("empty")}</p>
              </div>
            ) : shown.length === 0 ? (
              <div className="flex flex-col items-center gap-1 px-3 py-8 text-center">
                <p className="text-sm text-muted-foreground">{t("noMatch", { q: query.trim() })}</p>
                <Button type="button" variant="ghost" size="sm" onClick={() => setQuery("")}>
                  {t("clearSearch")}
                </Button>
              </div>
            ) : (
              <ul className="space-y-px">
                {shown.map((type) => {
                  const isEditing = editing === type.id;
                  const isArmed = armed === type.id;
                  const working = busy === type.id;
                  return (
                    <li
                      key={type.id}
                      data-type-id={type.id}
                      className={cn(
                        "rounded-md px-3 py-1.5 transition-colors duration-200",
                        isArmed ? "bg-destructive/10" : flash === type.id ? "bg-accent" : "hover:bg-accent/40",
                      )}
                    >
                      {isEditing ? (
                        <form
                          noValidate
                          onSubmit={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void submitRename(type);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <Input
                            autoFocus
                            dir="auto"
                            value={draft}
                            maxLength={COURSE_TYPE_NAME_MAX + 10}
                            aria-label={t("renameLabel", { name: type.name })}
                            aria-invalid={rowError?.id === type.id}
                            className="h-8"
                            onChange={(e) => {
                              setDraft(e.target.value);
                              setRowError(null);
                            }}
                          />
                          <Button type="submit" variant="ghost" size="icon-sm" disabled={working} aria-label={t("save")} title={t("save")} className={iconButton}>
                            {working ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={working}
                            aria-label={t("cancel")}
                            title={t("cancel")}
                            className={iconButton}
                            onClick={() => {
                              setEditing(null);
                              setRowError(null);
                            }}
                          >
                            <X className="size-4" />
                          </Button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span dir="auto" className="min-w-0 flex-1 truncate text-sm">
                            {type.name}
                          </span>
                          {!isArmed && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("renameLabel", { name: type.name })}
                              title={t("rename")}
                              className={iconButton}
                              onClick={() => startEdit(type)}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                          )}
                          {/* One click arms it, a second click deletes. Keyboard: Enter twice. */}
                          <Button
                            type="button"
                            variant={isArmed ? "destructive" : "ghost"}
                            size={isArmed ? "sm" : "icon-sm"}
                            disabled={working}
                            aria-label={isArmed ? t("deleteAgainLabel", { name: type.name }) : t("deleteLabel", { name: type.name })}
                            title={isArmed ? undefined : t("deleteTitle")}
                            className={isArmed ? "h-8 shrink-0 gap-1.5 px-2.5 text-xs" : cn(iconButton, "hover:text-destructive")}
                            onClick={() => (isArmed ? void confirmDelete(type) : arm(type))}
                            // Clicking somewhere else (or tabbing away) is "no".
                            onBlur={() => setArmed((a) => (a === type.id ? null : a))}
                          >
                            {working ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                            {isArmed && t("deleteAgain")}
                          </Button>
                        </div>
                      )}
                      {rowError?.id === type.id && (
                        <p role="alert" className="mt-1 text-xs text-destructive">
                          {rowError.message}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <DialogFooter className="shrink-0 flex-row items-center justify-between gap-2 border-t px-5 py-3 sm:justify-between">
          <span className="text-xs tabular-nums text-muted-foreground">
            {!loaded ? "" : q && searchable ? t("shownOf", { shown: shown.length, n: types.length }) : t("count", { n: types.length })}
          </span>
          <DialogClose asChild>
            <Button type="button" variant="outline" size="sm">
              {t("done")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
