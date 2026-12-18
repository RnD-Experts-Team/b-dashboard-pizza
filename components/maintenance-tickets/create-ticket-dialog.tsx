"use client";

import { useState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2, Loader2, Paperclip, X, Store, ChevronDown, Check, Search, ClipboardPaste, ArrowLeft, CheckCircle2, Wrench } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SearchCreateCombobox } from "./search-create-combobox";
import { IssueTroubleshooting, type TroubleshootingResult } from "./troubleshooting/issue-troubleshooting";
import { useAuth } from "@/lib/auth/use-auth";
import { toast } from "sonner";
import { maintenanceTicketsService, MaintenanceTicketsError } from "@/lib/api/services/maintenance-tickets.service";
import type { OverviewStore } from "@/lib/api/services/auth.service";
import type { CatalogIssue, Priority, TicketType, TroubleshootingTicketOutcome } from "@/types/maintenance-tickets.types";
import type { Impact } from "@/types/maintenance-system";
import { IMPACTS, PRIORITIES, vocabOptions, vocabText } from "@/lib/maintenance/vocabulary";
import { useDiscardGuard } from "@/components/storage/discard-guard";
import { PRIORITY_ACCENT, PRIORITY_ORDER } from "./status-accent";
import { useStorageLocations } from "@/components/maintenance-payments/use-payment-lookups";

/** The store picker's two choices that are not a store. */
const OTHER_PLACE = "__other__";
const STORAGE_PLACE = "__storage__";
/** The storage location list scrolls past this height. */
const STORAGE_LIST_MAX_PX = 240;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Types                                                                   */
/* ────────────────────────────────────────────────────────────────────────── */

interface IssueRow {
  id: string;
  issueId: number | null;
  otherTitle: string;
  priority: Priority;
  description: string;
  note: string;
  files: File[];
  /** How much it hurts the store; "" = not said. */
  impact: Impact | "";
  /**
   * How troubleshooting went, answered on the issue's troubleshooting page --
   * needed before the ticket can be sent when the issue has guides.
   */
  troubleshooting: {
    outcome: TroubleshootingTicketOutcome;
    guideId: number | null;
    guideTitle: string | null;
    version: number | null;
  } | null;
}

function makeRow(): IssueRow {
  return {
    id: Math.random().toString(36).slice(2),
    issueId: null,
    otherTitle: "",
    priority: "medium",
    description: "",
    note: "",
    files: [],
    impact: "",
    troubleshooting: null,
  };
}

/**
 * The first issue row from a report: the description as written, and the catalog issue whose
 * title matches the reported equipment (ignoring case), so a store ticket can be sent as is;
 * without a match the person picks the issue.
 */
function prefilledRow(prefill: { title: string; description: string }, catalog: CatalogIssue[]): IssueRow {
  const wanted = prefill.title.trim().toLowerCase();
  const live = catalog.filter((issue) => !issue.deletedAt);
  const match = wanted
    ? (live.find((issue) => issue.title.trim().toLowerCase() === wanted) ?? live.find((issue) => issue.title.toLowerCase().includes(wanted)))
    : undefined;
  return { ...makeRow(), issueId: match?.id ?? null, otherTitle: prefill.title, description: prefill.description };
}

interface CreateTicketDialogProps {
  open: boolean;
  /** Pre-selected store. When empty (all-stores mode), a store selector is shown inside the dialog. */
  storeId: string;
  catalogIssues: CatalogIssue[];
  /** The stores the selector offers (all-stores mode, and the MOS's place choice). */
  stores?: OverviewStore[];
  onClose: () => void;
  onSuccess: () => void;
  /** Fills the first issue row when the dialog opens (a Perfect Day "Equipment problem" report). */
  prefill?: { title: string; description: string };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Priority Select — colored dot + label + short description per level    */
/* ────────────────────────────────────────────────────────────────────────── */

/** The same words and colours as every priority badge (vocabulary + status-accent). */
function PrioritySelect({
  value,
  onChange,
  disabled,
}: {
  value: Priority;
  onChange: (v: Priority) => void;
  disabled?: boolean;
}) {
  const tv = useTranslations("maintenanceSystem");
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "flex h-9 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-sm shadow-sm transition-colors",
            "hover:bg-accent hover:text-accent-foreground",
            "focus:outline-none focus:ring-1 focus:ring-ring",
            "disabled:cursor-not-allowed disabled:opacity-50"
          )}
        >
          <span className={cn("h-2 w-2 shrink-0 rounded-full", PRIORITY_ACCENT[value].bar)} />
          <span className="flex-1 truncate text-start">{vocabText(tv, PRIORITIES[value])}</span>
          <ChevronDown className={cn("ms-auto h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-180")} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={4} className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-1 shadow-md">
        {PRIORITY_ORDER.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => { onChange(p); setOpen(false); }}
            className={cn(
              "flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-start transition-colors hover:bg-accent hover:text-accent-foreground",
              p === value && "bg-accent/60"
            )}
          >
            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", PRIORITY_ACCENT[p].bar)} />
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-1.5">
                <span className="text-sm font-medium">{vocabText(tv, PRIORITIES[p])}</span>
                <Check className={cn("h-3.5 w-3.5 shrink-0 text-primary", p !== value && "invisible")} />
              </span>
              <span className="block text-xs text-muted-foreground">{tv(`tickets.create.priorityHelp.${p}`)}</span>
            </span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Component                                                               */
/* ────────────────────────────────────────────────────────────────────────── */

export function CreateTicketDialog({
  open,
  storeId,
  catalogIssues,
  stores,
  onClose,
  onSuccess,
  prefill,
}: CreateTicketDialogProps) {
  const t = useTranslations("maintenanceTickets");
  const tv = useTranslations("maintenanceSystem");
  const { canAccessRoute } = useAuth();
  /** Same rule as the "Manage Catalog" button — also gates the Type selector and inline issue creation. */
  const canManageCatalog = canAccessRoute({
    service: "Maintenance",
    method: "POST",
    path: "/technicians",
  });
  const [rows, setRows] = useState<IssueRow[]>(() => [makeRow()]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  /** The form, or one row's troubleshooting page shown in its place. */
  const [view, setView] = useState<{ kind: "form" } | { kind: "troubleshooting"; rowId: string }>({ kind: "form" });
  const contentRef = useRef<HTMLDivElement>(null);
  // Each view starts at its top -- the form is not left scrolled to where the
  // troubleshooting page was.
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [view]);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  /** Storage locations are the MOS's: Storage shows only for who may list them. */
  const canPickStorage = canAccessRoute({ service: "Maintenance", method: "GET", path: "/storage-locations" });
  // With no store given (all-stores mode) the user picks one here. The MOS
  // gets the choice even when a store is given: that store comes picked, and
  // Storage / Other place are one click away.
  const needsStorePick = !storeId && !!stores?.length;
  const showPlace = needsStorePick || (Boolean(storeId) && canPickStorage);
  const [pickedStoreId, setPickedStoreId] = useState<string>("");
  const [ticketType, setTicketType] = useState<TicketType>("normal");
  const [otherStoreText, setOtherStoreText] = useState("");
  const isOtherStore = pickedStoreId === OTHER_PLACE;
  /** At one of our storage locations instead of a store. */
  const isStorage = pickedStoreId === STORAGE_PLACE;
  /** Not at a store: no catalog for the store, issues are typed in words. */
  const isStoreless = isOtherStore || isStorage;
  const [storageLocationId, setStorageLocationId] = useState<number | null>(null);
  /** The store the ticket is for: the one picked here, else the one given; none at storage or another place. */
  const activeStoreId = isStoreless ? "" : pickedStoreId || storeId;
  const storage = useStorageLocations(open && showPlace && canPickStorage);

  // Store picker popover state
  const [storePickerOpen, setStorePickerOpen] = useState(false);
  const [storeSearch, setStoreSearch] = useState("");
  const storeSearchRef = useRef<HTMLInputElement>(null);
  /** The stores to pick from: the list given, or just the given store. */
  const storeChoices: { id: string; name: string }[] = stores?.length
    ? stores.map((s) => ({ id: s.storeId ?? s.id, name: s.name }))
    : storeId
      ? [{ id: storeId, name: "" }]
      : [];
  const storeLabel = (c: { id: string; name: string }) => (c.name ? `${c.name} (${c.id})` : c.id);
  const filteredStores = storeSearch.trim()
    ? storeChoices.filter((c) => storeLabel(c).toLowerCase().includes(storeSearch.toLowerCase()))
    : storeChoices;

  // Local catalog issues — seeded from prop, grows when user creates new ones in-session
  const [localCatalogIssues, setLocalCatalogIssues] = useState<CatalogIssue[]>(() =>
    catalogIssues.filter((i) => !i.deletedAt)
  );
  const [catalogLoading, setCatalogLoading] = useState(false);

  // Re-seed on dialog open so it always reflects the latest catalog data
  useEffect(() => {
    if (open) {
      setPickedStoreId("");
      setTicketType("normal");
      setOtherStoreText("");
      setStorageLocationId(null);
      setStoreSearch("");
      setStorePickerOpen(false);
      setLocalCatalogIssues(catalogIssues.filter((i) => !i.deletedAt));
      if (prefill) setRows([prefilledRow(prefill, catalogIssues)]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Focus search input when store picker opens
  useEffect(() => {
    if (storePickerOpen) {
      setStoreSearch("");
      const t = setTimeout(() => storeSearchRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [storePickerOpen]);

  // Fetch issues for the effective store — the one picked here, else the one
  // passed via prop. Skips storage and the free-text "Other" place, which have
  // no catalog.
  useEffect(() => {
    if (!open) return;
    const effectiveStore = activeStoreId;
    if (!effectiveStore) return;
    let cancelled = false;
    setCatalogLoading(true);
    maintenanceTicketsService.getCatalogIssues(undefined, effectiveStore)
      .then((issues) => { if (!cancelled) setLocalCatalogIssues(issues.filter((i) => !i.deletedAt)); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setCatalogLoading(false); });
    return () => { cancelled = true; };
  }, [open, activeStoreId]);

  const comboItems = localCatalogIssues.map((i) => ({ id: i.id, label: i.title }));

  function issueTitle(row: IssueRow): string {
    return localCatalogIssues.find((i) => i.id === row.issueId)?.title ?? tv("tickets.create.thisIssue");
  }

  /** How many troubleshooting guides the row's issue has (0 for "Other"). */
  function guideCount(row: IssueRow): number {
    if (isStoreless || !row.issueId) return 0;
    return localCatalogIssues.find((i) => i.id === row.issueId)?.troubleshootingGuidesCount ?? 0;
  }

  /** The row's issue has guides, and troubleshooting has not been answered yet. */
  function troubleshootingPending(row: IssueRow): boolean {
    return guideCount(row) > 0 && row.troubleshooting === null;
  }

  const pendingRows = rows.filter(troubleshootingPending);

  function updateRow(id: string, patch: Partial<IssueRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  function addRow() {
    setRows((prev) => [...prev, makeRow()]);
  }

  /** Pastes clipboard images/files into a row's attachments (Ctrl+V on the file zone). */
  function handleRowPaste(row: IssueRow, e: React.ClipboardEvent) {
    const pasted = Array.from(e.clipboardData.items)
      .filter((item) => item.kind === "file")
      .map((item, i) => {
        const blob = item.getAsFile();
        if (!blob) return null;
        const ext = blob.type ? blob.type.split("/")[1] ?? "bin" : "bin";
        return new File([blob], `paste-${Date.now()}-${i}.${ext}`, { type: blob.type });
      })
      .filter((f): f is File => f !== null);
    if (pasted.length === 0) return;
    e.preventDefault();
    updateRow(row.id, { files: [...row.files, ...pasted] });
  }

  /** Arms the file zone for pasting when the mouse enters it (unless actively typing). */
  function handleZoneMouseEnter(e: React.MouseEvent<HTMLDivElement>) {
    const active = document.activeElement as HTMLElement | null;
    // Only avoid stealing focus while the user is typing in a text field — a
    // focused button (e.g. the dialog trigger) should not block arming the zone.
    const isTyping =
      active &&
      (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable);
    if (!isTyping) e.currentTarget.focus({ preventScroll: true });
  }

  function handleClose() {
    setRows([makeRow()]);
    setSubmitError(null);
    setView({ kind: "form" });
    onClose();
  }

  /** Something was typed or picked: closing asks first (UX rule 5). */
  const dirty =
    Boolean((pickedStoreId && pickedStoreId !== storeId) || otherStoreText.trim() || storageLocationId) ||
    rows.some((r) => Boolean(r.issueId !== null || r.otherTitle.trim() || r.description.trim() || r.note.trim() || r.files.length > 0 || r.impact || r.troubleshooting));
  const guard = useDiscardGuard(dirty, handleClose);

  function requestClose() {
    if (isSubmitting) return;
    guard.requestClose();
  }

  /** The answer from a row's troubleshooting page. */
  function handleTroubleshootingResult(rowId: string, result: TroubleshootingResult) {
    const row = rows.find((r) => r.id === rowId);
    setView({ kind: "form" });
    if (!row) return;

    if (result.outcome === "fixed") {
      // Logged by the page; nothing to open a ticket for.
      const rest = rows.filter((r) => r.id !== rowId);
      if (rest.length === 0) {
        toast.success(tv("tickets.create.fixedNoTicket", { issue: issueTitle(row) }));
        handleClose();
        return;
      }
      setRows(rest);
      toast.success(tv("tickets.create.fixedTakenOff", { issue: issueTitle(row) }));
      return;
    }

    updateRow(rowId, {
      troubleshooting: {
        outcome: result.outcome,
        guideId: result.guide?.id ?? null,
        guideTitle: result.guide?.title ?? null,
        version: result.guide?.version ?? null,
      },
    });
  }

  /** Creates a catalog issue and returns the new id. Called by SearchCreateCombobox. */
  async function createCatalogIssue(title: string): Promise<number> {
    const newIssue = await maintenanceTicketsService.createCatalogIssue({ title }, activeStoreId);
    setLocalCatalogIssues((prev) => [...prev, newIssue]);
    return newIssue.id;
  }

  async function handleSubmit() {
    setSubmitError(null);

    if (showPlace && !isStoreless && !activeStoreId) {
      setSubmitError(tv("tickets.create.pickStoreFirst"));
      return;
    }

    if (isOtherStore && !otherStoreText.trim()) {
      setSubmitError(tv("tickets.create.placeRequired"));
      return;
    }

    if (isStorage && !storageLocationId) {
      setSubmitError(tv("tickets.create.storageRequired"));
      return;
    }

    for (const row of rows) {
      if (isStoreless ? !row.otherTitle.trim() : !row.issueId) {
        setSubmitError(t("createDialog.validationSelectIssue"));
        return;
      }
      if (!row.description.trim()) {
        setSubmitError(t("createDialog.validationDescriptionRequired"));
        return;
      }
      if (troubleshootingPending(row)) {
        setSubmitError(tv("tickets.create.troubleshootPending", { issues: issueTitle(row) }));
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const payload = {
        issues: rows.map((row) => ({
          ...(isStoreless
            ? { other_title: row.otherTitle.trim() }
            : { issue_id: row.issueId! }),
          priority: row.priority,
          description: row.description.trim(),
          ...(row.note.trim() ? { notes: [{ body: row.note.trim() }] } : {}),
          ...(row.files.length ? { files: row.files } : {}),
          ...(row.impact ? { impact: row.impact } : {}),
          ...(guideCount(row) > 0 && row.troubleshooting
            ? {
                troubleshooting: row.troubleshooting.outcome,
                troubleshooting_guide_id: row.troubleshooting.guideId,
                troubleshooting_version: row.troubleshooting.version,
              }
            : {}),
        })),
        type: ticketType,
      };

      if (isStorage && storageLocationId) {
        await maintenanceTicketsService.createTicketOther({ storageLocationId }, payload);
      } else if (isOtherStore) {
        await maintenanceTicketsService.createTicketOther({ otherStore: otherStoreText.trim() }, payload);
      } else {
        await maintenanceTicketsService.createTicket(activeStoreId, payload);
      }

      setRows([makeRow()]);
      setSubmitError(null);
      setView({ kind: "form" });
      toast.success(tv("tickets.create.created"));
      onSuccess();
      onClose();
    } catch (err) {
      const message =
        err instanceof MaintenanceTicketsError ? err.message : t("createDialog.submitError");
      setSubmitError(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const troubleshootingRow = view.kind === "troubleshooting" ? rows.find((r) => r.id === view.rowId) ?? null : null;

  return (
    <>
    <Dialog open={open} onOpenChange={(next) => { if (!next) requestClose(); }}>
      <DialogContent
        className={cn("flex max-h-[90dvh] w-[95vw] flex-col gap-0 overflow-hidden p-0", troubleshootingRow ? "sm:max-w-3xl" : "sm:max-w-2xl")}
        onOpenAutoFocus={(e) => e.preventDefault()}
        // Escape inside an open issue search only closes that search.
        onEscapeKeyDown={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.("[data-combobox-open='true']")) e.preventDefault();
        }}
      >
        {/* Header and buttons stay put; only the form scrolls. */}
        <DialogHeader className="shrink-0 border-b px-5 pt-5 pb-4 pe-12 text-start sm:px-6">
          <DialogTitle className="font-heading font-semibold">
            {troubleshootingRow ? tv("tickets.create.troubleshootTitle", { issue: issueTitle(troubleshootingRow) }) : t("createDialog.title")}
          </DialogTitle>
          <DialogDescription>
            {troubleshootingRow ? tv("tickets.create.troubleshootIntro") : t("createDialog.description")}
          </DialogDescription>
        </DialogHeader>

        <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
        {troubleshootingRow && troubleshootingRow.issueId !== null && (
          <div className="space-y-4">
            <Button type="button" variant="ghost" size="sm" className="-ms-2" onClick={() => setView({ kind: "form" })}>
              <ArrowLeft className="me-1.5 h-4 w-4 rtl:rotate-180" aria-hidden="true" /> {tv("tickets.create.backToTicket")}
            </Button>
            <IssueTroubleshooting
              issueId={troubleshootingRow.issueId}
              mode="ticket"
              storeCode={activeStoreId || null}
              initialGuideId={troubleshootingRow.troubleshooting?.guideId ?? null}
              onResult={(result) => handleTroubleshootingResult(troubleshootingRow.id, result)}
            />
          </div>
        )}

        <div className={cn("space-y-4", troubleshootingRow && "hidden")}>
          {/* Where the problem is: in all-stores mode, and always for the MOS */}
          {showPlace && (
            <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
              <Label className="flex items-center gap-1.5 text-sm font-medium">
                <Store className="h-4 w-4 text-muted-foreground" />
                {tv("common.store")} <span className="text-destructive">*</span>
              </Label>
              <div className="flex gap-2">
                {/* Searchable store dropdown */}
                <Popover open={storePickerOpen} onOpenChange={setStorePickerOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      disabled={isStoreless}
                      className={cn(
                        "flex h-9 flex-1 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm shadow-sm transition-colors",
                        "hover:bg-accent hover:text-accent-foreground",
                        "focus:outline-none focus:ring-1 focus:ring-ring",
                        "disabled:cursor-not-allowed disabled:opacity-50",
                        activeStoreId && "border-primary/40 bg-primary/5"
                      )}
                    >
                      <span className={cn("flex-1 truncate text-start", !activeStoreId && "text-muted-foreground")}>
                        {activeStoreId
                          ? storeLabel(storeChoices.find((c) => c.id === activeStoreId) ?? { id: activeStoreId, name: "" })
                          : tv("tickets.create.selectStore")}
                      </span>
                      <ChevronDown className={cn("ms-auto h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150", storePickerOpen && "rotate-180")} />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" sideOffset={4} className="w-[var(--radix-popover-trigger-width)] min-w-[200px] p-0 shadow-md">
                    <div className="border-b px-2 py-1.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute start-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <input
                          ref={storeSearchRef}
                          value={storeSearch}
                          onChange={(e) => setStoreSearch(e.target.value)}
                          placeholder={tv("tickets.create.searchStores")}
                          className="w-full rounded-sm bg-transparent py-1 ps-7 pe-2 text-sm outline-none placeholder:text-muted-foreground"
                        />
                      </div>
                    </div>
                    <div className="max-h-52 overflow-y-auto p-1" onWheel={(e) => e.stopPropagation()}>
                      {filteredStores.length === 0 ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">{tv("tickets.create.noResults")}</p>
                      ) : (
                        filteredStores.map((c) => {
                          const id = c.id;
                          const label = storeLabel(c);
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => { setPickedStoreId(id); setStorePickerOpen(false); }}
                              className={cn(
                                "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground",
                                id === activeStoreId && "bg-accent/60 font-medium"
                              )}
                            >
                              <Check className={cn("h-3.5 w-3.5 shrink-0", id === activeStoreId ? "opacity-100" : "opacity-0")} />
                              {label}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </PopoverContent>
                </Popover>

                {/* Storage: one of our storage locations, instead of a store */}
                {canPickStorage ? (
                  <Button
                    type="button"
                    variant={isStorage ? "default" : "outline"}
                    size="sm"
                    className="h-9 shrink-0"
                    onClick={() => setPickedStoreId(isStorage ? "" : STORAGE_PLACE)}
                  >
                    {tv("tickets.create.storagePlace")}
                  </Button>
                ) : null}

                {/* Other button */}
                <Button
                  type="button"
                  variant={isOtherStore ? "default" : "outline"}
                  size="sm"
                  className="h-9 shrink-0"
                  onClick={() => setPickedStoreId(isOtherStore ? "" : OTHER_PLACE)}
                >
                  {tv("tickets.create.otherPlace")}
                </Button>
              </div>
              {isStorage && (
                <Select
                  value={storageLocationId ? String(storageLocationId) : ""}
                  onValueChange={(v) => setStorageLocationId(Number(v))}
                >
                  <SelectTrigger className="mt-1 w-full text-sm">
                    <SelectValue placeholder={storage.isLoading ? tv("common.loading") : tv("tickets.create.storagePick")} />
                  </SelectTrigger>
                  <SelectContent position="popper" style={{ maxHeight: STORAGE_LIST_MAX_PX, overflowY: "auto" }}>
                    {storage.locations.map((l) => (
                      <SelectItem key={l.id} value={String(l.id)}>
                        {l.code ? `${l.name} (${l.code})` : l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {isOtherStore && (
                <Input
                  className="mt-1 text-sm"
                  placeholder={tv("tickets.create.otherPlacePlaceholder")}
                  value={otherStoreText}
                  onChange={(e) => setOtherStoreText(e.target.value)}
                />
              )}
            </div>
          )}

          {/* Ticket type — only users with catalog-management access may choose it */}
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">{tv("tickets.create.type")}</Label>
            {canManageCatalog ? (
              <Select value={ticketType} onValueChange={(v) => setTicketType(v as TicketType)}>
                <SelectTrigger className="text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" style={{ maxHeight: 240, overflowY: "auto" }}>
                  <SelectItem value="normal">{tv("tickets.create.typeNormal")}</SelectItem>
                  <SelectItem value="preventive_maintenance">{tv("tickets.create.typePreventive")}</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">
                {tv("tickets.create.typeNormal")}
              </div>
            )}
          </div>

          <div className={cn("space-y-3", showPlace && !isStoreless && !activeStoreId && "pointer-events-none opacity-40")}>
          {rows.map((row, idx) => (
            <div key={row.id} className="rounded-lg border p-4 space-y-3">
              {/* Row header */}
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-muted-foreground">
                  {t("createDialog.issueRow", { number: idx + 1 })}
                </span>
                {rows.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive hover:text-destructive"
                    onClick={() => removeRow(row.id)}
                    aria-label={tv("tickets.create.removeIssue")}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>

              {/* Issue title */}
              <div className="space-y-1">
                <Label className="text-sm">
                  {t("createDialog.issueLabel")} <span className="text-destructive">*</span>
                </Label>
                {isStoreless ? (
                  <Input
                    className="text-sm"
                    placeholder={tv("tickets.create.otherIssuePlaceholder")}
                    value={row.otherTitle}
                    onChange={(e) => updateRow(row.id, { otherTitle: e.target.value })}
                  />
                ) : (
                  <SearchCreateCombobox
                    items={comboItems}
                    selectedId={row.issueId}
                    // A different issue has different guides: troubleshooting
                    // starts over, and opens straight away when it has any.
                    onSelect={(id) => {
                      updateRow(row.id, { issueId: id, troubleshooting: null });
                      const count = localCatalogIssues.find((i) => i.id === id)?.troubleshootingGuidesCount ?? 0;
                      if (count > 0) setView({ kind: "troubleshooting", rowId: row.id });
                    }}
                    onCreate={canManageCatalog ? createCatalogIssue : undefined}
                    placeholder={
                      catalogLoading
                        ? tv("tickets.create.loadingIssues")
                        : canManageCatalog
                        ? tv("tickets.create.searchOrCreate")
                        : tv("tickets.create.searchOnly")
                    }
                  />
                )}
              </div>

              {/* Troubleshooting: answered on the issue's own page. */}
              {guideCount(row) > 0 && (
                row.troubleshooting ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <p className="min-w-0 flex-1 text-sm">
                      {row.troubleshooting.outcome === "none_match"
                        ? tv("tickets.create.troubleshootDoneNone")
                        : row.troubleshooting.guideTitle
                          ? tv("tickets.create.troubleshootDoneTried", { guide: row.troubleshooting.guideTitle })
                          : tv("tickets.create.troubleshootDoneSteps")}
                    </p>
                    <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => setView({ kind: "troubleshooting", rowId: row.id })}>
                      {tv("tickets.create.viewStepsAgain")}
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2">
                    <Wrench className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <p className="min-w-0 flex-1 text-sm">
                      {tv("tickets.create.troubleshootFirst", { issue: issueTitle(row) })}
                    </p>
                    <Button type="button" size="sm" className="h-7" onClick={() => setView({ kind: "troubleshooting", rowId: row.id })}>
                      {tv("tickets.create.goTroubleshoot")}
                    </Button>
                  </div>
                )
              )}

              {/* Priority */}
              <div className="space-y-1">
                <Label className="text-sm">{t("createDialog.priorityLabel")}</Label>
                <PrioritySelect
                  value={row.priority}
                  onChange={(v) => updateRow(row.id, { priority: v })}
                />
              </div>

              {/* Impact: how much it hurts the store */}
              <div className="space-y-1">
                <Label className="text-sm" htmlFor={`impact-${row.id}`}>{tv("tickets.create.impact")}</Label>
                <Select value={row.impact} onValueChange={(v) => updateRow(row.id, { impact: v as Impact })}>
                  <SelectTrigger id={`impact-${row.id}`} className="text-sm">
                    <SelectValue placeholder={tv("tickets.create.impactPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {vocabOptions(IMPACTS).map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {vocabText(tv, o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{tv("tickets.create.impactHelp")}</p>
              </div>

              {/* Description */}
              <div className="space-y-1">
                <Label className="text-sm">
                  {t("createDialog.descriptionLabel")} <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  value={row.description}
                  onChange={(e) => updateRow(row.id, { description: e.target.value })}
                  placeholder={t("createDialog.descriptionPlaceholder")}
                  className="text-sm min-h-20"
                />
              </div>

              {/* Optional note */}
              <div className="space-y-1">
                <Label className="text-sm text-muted-foreground">
                  {t("createDialog.noteLabel")}
                  <span className="ms-1 text-xs font-normal opacity-60">{t("createDialog.optional")}</span>
                </Label>
                <Textarea
                  value={row.note}
                  onChange={(e) => updateRow(row.id, { note: e.target.value })}
                  placeholder={t("createDialog.notePlaceholder")}
                  className="text-sm min-h-14"
                />
              </div>

              {/* File attachments — paste-aware: hover the zone and Ctrl+V to attach */}
              <div className="space-y-1">
                <Label className="text-sm text-muted-foreground">
                  {t("createDialog.filesLabel")}
                  <span className="ms-1 text-xs font-normal opacity-60">{t("createDialog.optional")}</span>
                </Label>
                <input
                  type="file"
                  multiple
                  className="hidden"
                  ref={(el) => { fileInputRefs.current[row.id] = el; }}
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    if (picked.length) updateRow(row.id, { files: [...row.files, ...picked] });
                    e.target.value = "";
                  }}
                />
                <div
                  tabIndex={-1}
                  onPaste={(e) => handleRowPaste(row, e)}
                  onMouseEnter={handleZoneMouseEnter}
                  className={cn(
                    "rounded-md border border-dashed bg-muted/20 p-2 outline-none transition-all",
                    "hover:border-primary/50 hover:bg-primary/5",
                    "focus-within:border-primary/40 focus-within:ring-1 focus-within:ring-primary/30"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRefs.current[row.id]?.click()}
                    >
                      <Paperclip className="me-1.5 h-3.5 w-3.5" />
                      {t("createDialog.attachFiles")}
                    </Button>
                    <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground/60">
                      <ClipboardPaste className="h-3 w-3" aria-hidden="true" /> {tv("tickets.create.paste")}
                    </span>
                  </div>
                  {row.files.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {row.files.map((file, fi) => (
                        <li key={fi} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Paperclip className="h-3 w-3 shrink-0 opacity-50" />
                          <span className="truncate max-w-[220px]">{file.name}</span>
                          <button
                            type="button"
                            aria-label={t("createDialog.removeFile")}
                            onClick={() => updateRow(row.id, { files: row.files.filter((_, idx) => idx !== fi) })}
                            className="ms-auto text-destructive hover:opacity-80"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          ))}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={addRow}
          >
            <Plus className="me-1.5 h-4 w-4" />
            {t("createDialog.addIssue")}
          </Button>
          </div>{/* end dimmed wrapper */}

          {submitError && <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{submitError}</p>}
        </div>
        </div>

        {!troubleshootingRow && (
          <DialogFooter className="shrink-0 gap-2 border-t bg-muted/30 px-5 py-3 sm:items-center sm:px-6">
            {pendingRows.length > 0 && (
              <p className="me-auto text-sm text-muted-foreground">
                {tv("tickets.create.troubleshootPending", { issues: pendingRows.map(issueTitle).join(", ") })}
              </p>
            )}
            <Button variant="outline" onClick={requestClose} disabled={isSubmitting}>
              {t("createDialog.cancel")}
            </Button>
            <Button onClick={handleSubmit} disabled={isSubmitting || pendingRows.length > 0}>
              {isSubmitting && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t("createDialog.submit")}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
    {guard.dialog}
    </>
  );
}
