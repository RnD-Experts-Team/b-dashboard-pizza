"use client";

import { ChevronRight, Loader2 } from "lucide-react";
import { useLocale } from "next-intl";
import { anyOfRoles } from "@/lib/perfect-day/roles";
import { CATEGORY_ICON, STATUS_ICON, TEMPLATE_ICON, isTemplateIcon } from "@/lib/perfect-day/icons";
import { cn } from "@/lib/utils";
import type { ReportItTemplate, ReportType } from "@/types/perfect-day.types";
import { WIDE_TYPE_COUNT } from "./constants";
import { hasTypePicker, onlyType, pickKey, type ReportPick } from "./logic";
import { areaColors } from "@/lib/perfect-day/palette";

const StampIcon = STATUS_ICON.waiting_approval;

const SPINNER = <Loader2 className="size-3 shrink-0 animate-spin" aria-hidden="true" />;

/** The icon a report carries: its own, else its category's. */
export function ReportIcon({ template, className }: { template: ReportItTemplate; className?: string }) {
  const Icon = isTemplateIcon(template.icon) ? TEMPLATE_ICON[template.icon] : CATEGORY_ICON[template.category];
  return <Icon className={className} aria-hidden="true" />;
}

/** The small rounded square behind a report's icon, tinted in its area's Dashboard V1 colour. */
export function IconTile({ template }: { template: ReportItTemplate }) {
  return (
    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", areaColors(template.category).tile)}>
      <ReportIcon template={template} className="size-4" />
    </span>
  );
}

interface TypeButtonProps {
  template: ReportItTemplate;
  type: ReportType;
  busy: string | null;
  onPick: (pick: ReportPick) => void;
}

/** One type of a report: a chip button; a type that needs an OK carries a stamp and its roles ("Upper MGMT or Schedule Specialist"). */
function TypeButton({ template, type, busy, onPick }: TypeButtonProps) {
  const spinning = busy === pickKey(template.id, type.id);
  const locale = useLocale();
  const approvers = anyOfRoles(type.approval_roles, locale);
  return (
    <button
      type="button"
      disabled={busy !== null}
      onClick={() => onPick({ template, type })}
      className="inline-flex min-h-7 items-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-xs transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-60"
    >
      {type.label}
      {approvers && (
        <span className="inline-flex items-center gap-1 border-s border-border ps-1.5 text-[10.5px] text-muted-foreground">
          <StampIcon className="size-3" aria-hidden="true" />
          {approvers}
        </span>
      )}
      {spinning && SPINNER}
    </button>
  );
}

interface ReportCardProps {
  template: ReportItTemplate;
  /** The 380 px panel: one column, no spanning. */
  narrow: boolean;
  /** Key of the pick being created, null when nothing is. */
  busy: string | null;
  /** "Report again": this card is the one to look at. */
  highlighted: boolean;
  onPick: (pick: ReportPick) => void;
}

/**
 * One report: its icon, full name (wraps), one-line description, then its types as chips.
 * A report without types is a single button with a chevron.
 */
export function ReportCard({ template, narrow, busy, highlighted, onPick }: ReportCardProps) {
  const locale = useLocale();
  const ring = highlighted ? "ring-2 ring-primary/50" : "";
  const text = (
    <span className="min-w-0 flex-1">
      <span className="block text-[13px] font-semibold leading-snug">{template.name}</span>
      {template.description && <span className="mt-0.5 block text-[11.5px] leading-snug text-muted-foreground">{template.description}</span>}
    </span>
  );

  if (!hasTypePicker(template)) {
    // No types, or only one: one tap files it (under that type, which carries who must OK it).
    const type = onlyType(template);
    const onlyApprovers = anyOfRoles(type?.approval_roles, locale);
    const spinning = busy === pickKey(template.id, type?.id);
    return (
      <button
        type="button"
        data-template-id={template.id}
        disabled={busy !== null}
        onClick={() => onPick({ template, type })}
        className={cn(
          "flex w-full min-w-0 items-center gap-2.5 rounded-[10px] border border-border bg-card px-3 py-2.5 text-start transition-colors hover:bg-muted/60 disabled:pointer-events-none disabled:opacity-60",
          ring,
        )}
      >
        <IconTile template={template} />
        <span className="min-w-0 flex-1">
          {text}
          {onlyApprovers && (
            <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
              <StampIcon className="size-3" aria-hidden="true" />
              {onlyApprovers}
            </span>
          )}
        </span>
        {spinning ? SPINNER : <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />}
      </button>
    );
  }

  const wide = !narrow && template.types.length >= WIDE_TYPE_COUNT;
  return (
    <div
      data-template-id={template.id}
      className={cn("flex min-w-0 flex-col gap-2 rounded-[10px] border border-border bg-card px-3 py-2.5", wide && "sm:col-span-2", ring)}
    >
      <div className="flex items-start gap-2.5">
        <IconTile template={template} />
        {text}
      </div>
      <div className="flex flex-wrap gap-1.5 ps-10.5">
        {template.types.map((type) => (
          <TypeButton key={type.id} template={template} type={type} busy={busy} onPick={onPick} />
        ))}
      </div>
    </div>
  );
}
