import type { AssignmentGrid } from "@/types/cleaning.types";
import { groupByFrequency, type AssignmentDraft } from "./assignments";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Assign grid → PNG (browser only).                                          */
/*                                                                            */
/*  Drawn straight onto a canvas from the DRAFT rather than screenshotting the */
/*  page: the picture is always the same clean, print-friendly sheet (white,   */
/*  full names, every task — not only the filtered ones, not the part that is  */
/*  scrolled into view), whatever theme or width the manager is looking at.    */
/* ────────────────────────────────────────────────────────────────────────── */

export interface AssignmentsImageLabels {
  /** Big line, e.g. "Cleaning Assignments — 2026-12-15". */
  title: string;
  /** Under it, e.g. the store name. */
  subtitle: string;
  /** The task column's header. */
  taskColumn: string;
  /** Band names by frequency key. */
  frequency: Record<string, string>;
  /** "17 tasks" for a band. */
  groupCount: (count: number) => string;
  /** The footer row's label — how many tasks each person holds. */
  totalRow: string;
  /** Marks a suggestion that was not saved yet. */
  suggested: string;
}

const FONT = `ui-sans-serif, system-ui, "Segoe UI", Roboto, Arial, "Noto Sans Arabic", sans-serif`;
const SCALE = 2;
const PAD = 24;
const ROW_H = 28;
const BAND_H = 24;
const COL_W = 104;
const NAME_LINE_H = 15;
const MAX_NAME_LINES = 3;
const COUNT_W = 44;
const BOX = 16;

const INK = "#111827";
const MUTED = "#6b7280";
const LINE = "#e5e7eb";
const BAND = "#f3f4f6";

export function assignmentsImageFileName(date: string): string {
  return `cleaning-assignments-${date}.png`;
}

export async function buildAssignmentsImage(
  grid: AssignmentGrid,
  draft: AssignmentDraft,
  labels: AssignmentsImageLabels
): Promise<Blob> {
  const groups = groupByFrequency(grid.tasks);
  const ticked = (taskId: number, fallback: number[]) => draft[taskId] ?? fallback;

  // Measure first, so the sheet is exactly as wide/tall as its content.
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) throw new Error("Canvas is not available.");
  const measure = (text: string, px: number, weight = 400) => {
    probe.font = `${weight} ${px}px ${FONT}`;
    return probe.measureText(text).width;
  };

  const taskColW = Math.min(
    360,
    Math.max(
      140,
      ...grid.tasks.map((t) => measure(t.name, 13, 500) + (t.copiedFrom != null ? measure(labels.suggested, 10) + 18 : 0)),
      measure(labels.totalRow, 12, 600)
    ) + 24
  );
  // Names stay horizontal and complete: wrapped onto as many short lines as they
  // need inside their own column.
  const wrap = (value: string, px: number, weight: number, maxW: number): string[] => {
    const lines: string[] = [];
    let line = "";
    for (const word of value.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next, px, weight) > maxW) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [value];
  };
  const nameLines = grid.employees.map((e) => wrap(e.name, 12, 600, COL_W - 12));
  const headH = Math.max(1, ...nameLines.map((l) => l.length)) * NAME_LINE_H + 20;

  const bands = groups.length > 1 ? groups.length : 0;
  const bodyH = grid.tasks.length * ROW_H + bands * BAND_H;
  const tableW = taskColW + grid.employees.length * COL_W + COUNT_W;
  const titleH = 56;
  const width = Math.max(tableW, measure(labels.title, 20, 700)) + PAD * 2;
  const height = PAD + titleH + headH + bodyH + ROW_H + PAD;

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * SCALE);
  canvas.height = Math.ceil(height * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  ctx.scale(SCALE, SCALE);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "middle";

  const text = (
    value: string,
    x: number,
    y: number,
    opts: { px?: number; weight?: number; color?: string; align?: CanvasTextAlign } = {}
  ) => {
    ctx.font = `${opts.weight ?? 400} ${opts.px ?? 12}px ${FONT}`;
    ctx.fillStyle = opts.color ?? INK;
    ctx.textAlign = opts.align ?? "left";
    ctx.fillText(value, x, y);
  };
  const hline = (y: number, x1 = PAD, x2 = PAD + tableW) => {
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1, Math.round(y) + 0.5);
    ctx.lineTo(x2, Math.round(y) + 0.5);
    ctx.stroke();
  };
  const colX = (i: number) => PAD + taskColW + i * COL_W;

  // Title block
  text(labels.title, PAD, PAD + 14, { px: 20, weight: 700 });
  text(labels.subtitle, PAD, PAD + 38, { px: 13, color: MUTED });

  // Header: each person's full name, horizontal, wrapped inside its own column
  const headTop = PAD + titleH;
  ctx.fillStyle = BAND;
  ctx.fillRect(PAD, headTop, tableW, headH);
  text(labels.taskColumn, PAD + 12, headTop + headH - 14, { px: 12, weight: 600, color: MUTED });
  grid.employees.forEach((emp, i) => {
    const lines = nameLines[i];
    const x = colX(i) + COL_W / 2;
    // bottom-aligned block: the last line sits just above the header's edge
    lines.forEach((line, k) => {
      const y = headTop + headH - 14 - (lines.length - 1 - k) * NAME_LINE_H;
      text(line, x, y, { px: 12, weight: 600, align: "center" });
    });
  });
  hline(headTop + headH);

  // Body
  let y = headTop + headH;
  const drawBox = (cx: number, cy: number, on: boolean, dashed: boolean) => {
    const x = cx - BOX / 2;
    const top = cy - BOX / 2;
    ctx.beginPath();
    ctx.roundRect(x, top, BOX, BOX, 4);
    if (on) {
      ctx.fillStyle = dashed ? "#374151" : INK;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(dashed ? [3, 2] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x + 4, top + 8.5);
      ctx.lineTo(x + 7, top + 11.5);
      ctx.lineTo(x + 12.5, top + 5);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#9ca3af";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  };

  for (const group of groups) {
    if (bands) {
      ctx.fillStyle = BAND;
      ctx.fillRect(PAD, y, tableW, BAND_H);
      const name = labels.frequency[group.frequency] ?? group.frequency;
      text(name, PAD + 12, y + BAND_H / 2, { px: 11, weight: 700, color: MUTED });
      text(labels.groupCount(group.tasks.length), PAD + 12 + measure(name, 11, 700) + 8, y + BAND_H / 2, {
        px: 11,
        color: MUTED,
      });
      y += BAND_H;
      hline(y);
    }
    for (const task of group.tasks) {
      const ids = new Set(ticked(task.taskId, task.employeeIds));
      const suggested = task.copiedFrom != null;
      text(task.name, PAD + 12, y + ROW_H / 2, { px: 13, weight: 500 });
      if (suggested) {
        text(labels.suggested, PAD + 12 + measure(task.name, 13, 500) + 8, y + ROW_H / 2, { px: 10, color: MUTED });
      }
      grid.employees.forEach((emp, i) => drawBox(colX(i) + COL_W / 2, y + ROW_H / 2, ids.has(emp.id), suggested));
      text(ids.size > 0 ? String(ids.size) : "–", PAD + tableW - COUNT_W / 2, y + ROW_H / 2, {
        px: 12,
        weight: ids.size > 0 ? 700 : 400,
        color: ids.size > 0 ? INK : MUTED,
        align: "center",
      });
      y += ROW_H;
      hline(y);
    }
  }

  // Footer: how many tasks each person holds
  text(labels.totalRow, PAD + 12, y + ROW_H / 2, { px: 12, weight: 600, color: MUTED });
  grid.employees.forEach((emp, i) => {
    const n = grid.tasks.filter((t) => ticked(t.taskId, t.employeeIds).includes(emp.id)).length;
    text(String(n), colX(i) + COL_W / 2, y + ROW_H / 2, { px: 12, weight: 700, align: "center" });
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not create the image."))), "image/png");
  });
}
