"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Loader2, Lock, Pencil, Plus, RotateCw, Search, Tags, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CalendarWriteError } from "@/lib/api/services/calendar-toolbox.service";
import { TYPE_NAME_MAX, checkTypeName, splitTypes, typeNameKey, type CalendarType } from "@/lib/calendar/calendar-types";
import { useCalendarTypesStore } from "@/lib/store/calendar-types.store";
import { cn } from "@/lib/utils";

/** How long an armed bin waits for its second click. */
const ARM_MS = 4000;

/** From this many of the admin's own types on, the list gets a search box. */
const SEARCH_FROM = 7;

/**
 * The event Type list, managed by a super admin (FRONTEND_UPDATE_2026-11-30): add, rename, delete. Opened from the
 * add dialog's Type field and from the calendar page's header — both only for a super admin
 * (`useCanManageTypes`). Everyone else picks from the list and never sees this.
 *
 * Laid out to stay usable with many types (user-requested 2026-12-01): the dialog never grows past the screen — the
 * heading, the "add" row and the footer stay put and only the list of the admin's OWN types scrolls, with a search box
 * once there are a few; a type just added scrolls into view and flashes. The STANDARD types the calendar already has
 * sit in a folded section below (locked: they can't be renamed or deleted) — folded because they never change.
 *
 * A name is 1 to 40 characters, unique ignoring case (a standard name is taken too) — checked here first, and the
 * server's own 422 (`errors.name`) is shown when it still disagrees. Rename changes what every event using the type
 * is called; delete only takes it off the list (events keep showing its name), so it asks first.
 */
export function TypesManagerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("calendar.types");
  const tc = useTranslations("calendar.categories");
  const { types, status, error, load, add, rename, remove, seedStandard } = useCalendarTypesStore();
  const split = useMemo(() => splitTypes(types), [types]);
  const [seeding, setSeeding] = useState(false);
  const [name, setName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  /** The type whose bin was clicked once: a second click (or a double-click) deletes it. Disarms by itself. */
  const [armed, setArmed] = useState<number | null>(null);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);
  const [query, setQuery] = useState("");
  const [showStandard, setShowStandard] = useState(false);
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
    setShowStandard(false);
    setFlash(null);
  }, [open, load]);

  // A type just added: bring it into view, light it up for a moment.
  useEffect(() => {
    if (flash == null) return;
    listRef.current?.querySelector<HTMLElement>(`[data-type-id="${flash}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const id = setTimeout(() => setFlash(null), 1800);
    return () => clearTimeout(id);
  }, [flash]);

  const q = typeNameKey(query);
  const searchable = split.custom.length >= SEARCH_FROM;
  const shown = useMemo(() => (q && searchable ? split.custom.filter((x) => typeNameKey(x.name).includes(q)) : split.custom), [split.custom, q, searchable]);

  const problem = (p: ReturnType<typeof checkTypeName>) => (p ? t(`errors.${p}`, { n: TYPE_NAME_MAX }) : null);
  /** What a failed request says: the server's own words on a 422, else a plain sentence. */
  const said = (err: unknown): string => {
    const e = err instanceof CalendarWriteError ? err : null;
    if (e?.kind === "invalid") return e.fields.name?.[0] ?? (e.message || t("errors.other"));
    return t(`errors.${e?.kind === "forbidden" || e?.kind === "notFound" || e?.kind === "network" || e?.kind === "auth" ? e.kind : "other"}`);
  };

  const submitAdd = async (ev: FormEvent) => {
    ev.preventDefault();
    // Never reaches a form this dialog is opened from (a submit bubbles through React portals).
    ev.stopPropagation();
    const p = problem(checkTypeName(name, types));
    if (p) return setAddError(p);
    setAdding(true);
    setAddError(null);
    try {
      const created = await add(name.trim());
      toast.success(t("added", { name: created.name }));
      setName("");
      // The new one must be on screen: no search hiding it, and it flashes where it landed.
      setQuery("");
      setFlash(created.id);
      addRef.current?.focus();
    } catch (err) {
      setAddError(said(err));
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (type: CalendarType) => {
    disarm();
    setRowError(null);
    setEditing(type.id);
    setDraft(type.name);
  };

  const submitRename = async (type: CalendarType) => {
    const trimmed = draft.trim();
    // Nothing changed: just close it.
    if (trimmed === type.name) return setEditing(null);
    const p = problem(checkTypeName(draft, types, type.id));
    if (p) return setRowError({ id: type.id, message: p });
    setBusy(type.id);
    setRowError(null);
    try {
      const renamed = await rename(type.id, trimmed);
      toast.success(t("renamed", { name: renamed.name }));
      setEditing(null);
      setFlash(renamed.id);
    } catch (err) {
      setRowError({ id: type.id, message: said(err) });
      if (err instanceof CalendarWriteError && err.kind === "notFound") setEditing(null);
    } finally {
      setBusy(null);
    }
  };

  /** Delete asks nothing in a box: the first click only arms the bin (it turns red and says so), the second click deletes. */
  function disarm() {
    if (armTimer.current) clearTimeout(armTimer.current);
    armTimer.current = null;
    setArmed(null);
  }
  const arm = (type: CalendarType) => {
    setEditing(null);
    setRowError(null);
    setArmed(type.id);
    if (armTimer.current) clearTimeout(armTimer.current);
    // Changed their mind: it goes back to a bin after a few seconds.
    armTimer.current = setTimeout(() => setArmed((a) => (a === type.id ? null : a)), ARM_MS);
  };
  useEffect(
    () => () => {
      if (armTimer.current) clearTimeout(armTimer.current);
    },
    [],
  );

  /** Undo a delete: adding the same name again brings the type back (the server gives it its old id). */
  const undoDelete = async (type: CalendarType) => {
    try {
      const back = await add(type.name);
      toast.success(t("restored", { name: back.name }));
      setFlash(back.id);
    } catch (err) {
      toast.error(said(err));
    }
  };

  const confirmDelete = async (type: CalendarType) => {
    disarm();
    setBusy(type.id);
    setRowError(null);
    try {
      await remove(type.id);
      toast.success(t("deleted", { name: type.name }), {
        description: t("deleteHint"),
        // Long enough to reach Undo (the default 4 s is too short to read the line and move the mouse).
        duration: 8000,
        // An open modal dialog turns off pointer events outside it, toasts included: without this a click on
        // Undo falls through to the dialog's overlay (and closes the manager) instead of reaching the button.
        style: { pointerEvents: "auto" },
        action: { label: t("undo"), onClick: () => void undoDelete(type) },
      });
    } catch (err) {
      setRowError({ id: type.id, message: said(err) });
    } finally {
      setBusy(null);
    }
  };

  /** Bridge until the server holds the standard types itself: create the missing ones, on this super admin's click. */
  const seed = async () => {
    setSeeding(true);
    try {
      const r = await seedStandard();
      if (r.error) toast.error(said(r.error));
      else toast.success(t("seeded", { n: r.created }));
    } finally {
      setSeeding(false);
    }
  };

  const iconButton = "size-8 shrink-0 text-muted-foreground hover:text-foreground";
  const loaded = status !== "loading" && !(status === "error" && !types.length);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[min(40rem,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-lg"
        // A toast sits outside the dialog: clicking its Undo must not count as "clicked away" and close the manager.
        onInteractOutside={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.("[data-sonner-toast]")) e.preventDefault();
        }}
        // Escape closes an open rename or delete question first, and only then the dialog (the dialog handles
        // Escape before an input's own key handler would run, so it has to be decided here).
        onEscapeKeyDown={(e) => {
          if (editing != null || armed != null) {
            e.preventDefault();
            setEditing(null);
            disarm();
            setRowError(null);
          }
        }}
      >
        <DialogHeader className="shrink-0 space-y-1 border-b px-6 pb-4 pt-5 text-start">
          <DialogTitle className="font-heading">{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submitAdd} noValidate className="shrink-0 space-y-1.5 border-b px-6 py-4">
          <div className="flex items-center gap-2">
            <Input
              ref={addRef}
              dir="auto"
              value={name}
              maxLength={TYPE_NAME_MAX}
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
            <p className="text-xs text-muted-foreground">{t("addHint", { n: TYPE_NAME_MAX })}</p>
          )}
        </form>

        {/* ── Custom types (the ones a super admin added): the part that scrolls ── */}
        <div className="flex min-h-0 flex-1 flex-col">
          {loaded && (
            <div className="flex shrink-0 items-center gap-2 px-6 pb-1 pt-3">
              <h3 className="flex items-center gap-1.5 text-sm font-medium">
                {t("customTypes")}
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                  {split.custom.length}
                </span>
              </h3>
              {searchable && (
                <label className="relative ms-auto block w-44 max-w-[55%]">
                  <span className="sr-only">{t("searchLabel")}</span>
                  <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    autoComplete="off"
                    value={query}
                    placeholder={t("searchPlaceholder")}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-8 w-full rounded-md border bg-background pe-2 ps-8 text-sm shadow-xs outline-none transition-[color,box-shadow,border-color] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>
              )}
            </div>
          )}

          <div ref={listRef} className="min-h-28 flex-1 overflow-y-auto overscroll-contain px-3 pb-2" aria-busy={status === "loading"}>
            {status === "loading" ? (
              <p className="flex items-center justify-center gap-2 px-3 py-10 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                {t("loading")}
              </p>
            ) : status === "error" && !types.length ? (
              <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
                <p className="text-sm text-muted-foreground">{error === "notFound" ? t("errors.notLive") : t("errors.loadFailed")}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                  <RotateCw className="size-3.5" />
                  {t("retry")}
                </Button>
              </div>
            ) : split.custom.length === 0 ? (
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
                            maxLength={TYPE_NAME_MAX}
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
                          {/* One click arms it, a second click (or a double-click) deletes. Keyboard: Enter twice. */}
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

        {/* ── Standard types: built in, folded away (they never change) ── */}
        {loaded && (
          <section className="shrink-0 border-t px-6 py-2.5" aria-label={t("standardTitle")}>
            <button
              type="button"
              onClick={() => setShowStandard((v) => !v)}
              aria-expanded={showStandard}
              className="flex w-full items-center gap-2 rounded-md py-1 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="font-medium">{t("standardTitle")}</span>
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                {split.standard.length}
              </span>
              <span className="ms-auto text-xs text-muted-foreground">{showStandard ? t("hide") : t("show")}</span>
              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", showStandard && "rotate-180")} aria-hidden />
            </button>

            {showStandard && (
              <div className="space-y-2 pb-1 pt-1.5">
                <p className="text-xs text-muted-foreground">{t("standardHint")}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {split.standard.map((s) => (
                    <li
                      key={s.name}
                      title={s.type ? undefined : t("notOnServer")}
                      className={cn(
                        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs",
                        s.type ? "bg-muted/50 text-foreground" : "border-dashed text-muted-foreground",
                      )}
                    >
                      {s.key ? tc(s.key) : s.name}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Always visible while some are missing: that is the one thing here that needs doing. */}
            {split.missing.length > 0 && (
              <div className="mt-1.5 flex items-center justify-between gap-3 rounded-md border border-dashed px-3 py-2">
                <p className="text-xs text-muted-foreground">{t("missingNotice", { n: split.missing.length })}</p>
                <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={seeding} onClick={() => void seed()}>
                  {seeding && <Loader2 className="size-3.5 animate-spin" />}
                  {t("seed")}
                </Button>
              </div>
            )}
          </section>
        )}

        <DialogFooter className="shrink-0 flex-row items-center justify-between gap-2 border-t px-6 py-3 sm:justify-between">
          <span className="text-xs tabular-nums text-muted-foreground">
            {!loaded ? "" : q && searchable ? t("shownOf", { shown: shown.length, n: split.custom.length }) : t("count", { n: split.custom.length })}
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
