"use client";

import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Actions → Employee Screenshot: which picture for the staff board.
 *
 *   Standard — the grid as it is, without hours, totals or shift labels.
 *   Colored  — a bigger, colored timetable made for reading at a glance.
 *
 * Each option carries a small sketch of what it produces, so the choice is
 * made by looking rather than by reading.
 */

export type EmployeeShotKind = "standard" | "colored";

function StandardSketch() {
  return (
    <div className="grid grid-cols-4 gap-0.5 rounded border bg-card p-1.5">
      {Array.from({ length: 12 }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "h-2.5 rounded-[2px]",
            i % 4 === 0 ? "bg-muted-foreground/30" : i % 3 === 0 ? "border border-border" : "bg-transparent",
          )}
        />
      ))}
    </div>
  );
}

function ColoredSketch() {
  return (
    <div className="grid grid-cols-4 gap-0.5 rounded border border-slate-700 bg-[#DCE2EB] p-1.5">
      {Array.from({ length: 12 }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "h-2.5 rounded-[2px]",
            i < 4
              ? "bg-slate-800"
              : i % 4 === 0
                ? "bg-[#E3E8EF]"
                : i % 3 === 0
                  ? "bg-slate-800"
                  : "bg-[#EEF1F6]",
          )}
        />
      ))}
    </div>
  );
}

const OPTIONS: {
  kind: EmployeeShotKind;
  title: string;
  hint: string;
  Sketch: () => React.JSX.Element;
}[] = [
  {
    kind: "standard",
    title: "Standard",
    hint: "The grid as it is, without hours or labels.",
    Sketch: StandardSketch,
  },
  {
    kind: "colored",
    title: "Colored",
    hint: "A bigger, easier-to-read timetable for the staff board.",
    Sketch: ColoredSketch,
  },
];

export function EmployeeScreenshotDialog({
  open,
  onOpenChange,
  busy,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Which one is being captured right now, if any. */
  busy: EmployeeShotKind | null;
  onPick: (kind: EmployeeShotKind) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Employee screenshot</DialogTitle>
          <DialogDescription>
            Pick the version to download for your staff.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {OPTIONS.map(({ kind, title, hint, Sketch }) => (
            <button
              key={kind}
              type="button"
              disabled={busy !== null}
              onClick={() => onPick(kind)}
              className="group flex flex-col gap-2 rounded-lg border p-3 text-start transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60"
            >
              <Sketch />
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                {busy === kind && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {title}
              </span>
              <span className="text-xs text-muted-foreground">{hint}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
