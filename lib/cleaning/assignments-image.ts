import type { AssignmentGrid } from "@/types/cleaning.types";
import { groupByFrequency, type AssignmentDraft } from "./assignments";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Assign grid → PNG (browser only).                                          */
/*                                                                            */
/*  Drawn straight onto a canvas from the DRAFT rather than screenshotting the */
/*  page: the picture is always the same sheet (full names, every task — not   */
/*  only the filtered ones, not the part that is scrolled into view), whatever  */
/*  theme or width the manager is looking at. Dark board with colour, like the  */
/*  Cleaning Report's colourful export (amber title + header bands, green =    */
/*  planned, sky = suggested, a calm tint per frequency). Literal hex on       */
/*  purpose: a canvas cannot read the app's theme tokens.                      */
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

const INK = "#f1f5f9";
const MUTED = "#94a3b8";
const BOARD = "#0b1020";
const ROW_A = "#111827";
const ROW_B = "#0f1627";
const LINE = "#273449";
const TITLE_BG = "#b45309"; // amber-700
const TITLE_INK = "#fffbeb";
const TITLE_SUB = "#fde68a";
const HEAD_BG = "#78350f"; // amber-900
const HEAD_INK = "#fef3c7";
const OK = "#22c55e"; // planned
const OK_INK = "#052e16";
const SUGGEST = "#38bdf8"; // suggested, not saved yet
const SUGGEST_INK = "#082f49";
const WARN = "#fbbf24"; // nobody on this task
const BOX_EMPTY = "#0b1020";
const BOX_LINE = "#475569";

/** A calm tint per frequency band: [background, text]. */
const BAND_STYLE: Record<string, [string, string]> = {
  daily: ["#0c4a6e", "#bae6fd"],
  hourly: ["#4c1d95", "#ddd6fe"],
  weekly: ["#064e3b", "#a7f3d0"],
  monthly: ["#7c2d12", "#fed7aa"],
};
const BAND_FALLBACK: [string, string] = ["#334155", "#e2e8f0"];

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

  ctx.fillStyle = BOARD;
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

  // Title block — an amber band over the table's width, like the report's
  ctx.fillStyle = TITLE_BG;
  ctx.beginPath();
  ctx.roundRect(PAD, PAD, tableW, titleH - 8, [8, 8, 0, 0]);
  ctx.fill();
  text(labels.title, PAD + 14, PAD + 15, { px: 20, weight: 800, color: TITLE_INK });
  text(labels.subtitle, PAD + 14, PAD + 37, { px: 13, color: TITLE_SUB });

  // Header: each person's full name, horizontal, wrapped inside its own column
  const headTop = PAD + titleH;
  ctx.fillStyle = HEAD_BG;
  ctx.fillRect(PAD, headTop, tableW, headH);
  text(labels.taskColumn, PAD + 12, headTop + headH - 14, { px: 12, weight: 700, color: HEAD_INK });
  grid.employees.forEach((emp, i) => {
    const lines = nameLines[i];
    const x = colX(i) + COL_W / 2;
    // bottom-aligned block: the last line sits just above the header's edge
    lines.forEach((line, k) => {
      const y = headTop + headH - 14 - (lines.length - 1 - k) * NAME_LINE_H;
      text(line, x, y, { px: 12, weight: 600, color: HEAD_INK, align: "center" });
    });
  });

  // Body
  let y = headTop + headH;
  const drawBox = (cx: number, cy: number, on: boolean, dashed: boolean) => {
    const x = cx - BOX / 2;
    const top = cy - BOX / 2;
    ctx.beginPath();
    ctx.roundRect(x, top, BOX, BOX, 4);
    if (on) {
      // planned = solid green, suggested (not saved yet) = sky with a dashed edge
      ctx.fillStyle = dashed ? SUGGEST : OK;
      ctx.fill();
      if (dashed) {
        ctx.strokeStyle = SUGGEST_INK;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = dashed ? SUGGEST_INK : OK_INK;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x + 4, top + 8.5);
      ctx.lineTo(x + 7, top + 11.5);
      ctx.lineTo(x + 12.5, top + 5);
      ctx.stroke();
    } else {
      ctx.fillStyle = BOX_EMPTY;
      ctx.fill();
      ctx.strokeStyle = BOX_LINE;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  };

  let rowNo = 0;
  for (const group of groups) {
    if (bands) {
      const [bandBg, bandInk] = BAND_STYLE[group.frequency] ?? BAND_FALLBACK;
      ctx.fillStyle = bandBg;
      ctx.fillRect(PAD, y, tableW, BAND_H);
      const name = labels.frequency[group.frequency] ?? group.frequency;
      text(name, PAD + 12, y + BAND_H / 2, { px: 11, weight: 800, color: bandInk });
      text(labels.groupCount(group.tasks.length), PAD + 12 + measure(name, 11, 800) + 8, y + BAND_H / 2, {
        px: 11,
        color: bandInk,
      });
      y += BAND_H;
    }
    for (const task of group.tasks) {
      const ids = new Set(ticked(task.taskId, task.employeeIds));
      const suggested = task.copiedFrom != null;
      ctx.fillStyle = rowNo++ % 2 === 0 ? ROW_A : ROW_B;
      ctx.fillRect(PAD, y, tableW, ROW_H);
      text(task.name, PAD + 12, y + ROW_H / 2, { px: 13, weight: 600 });
      if (suggested) {
        text(labels.suggested, PAD + 12 + measure(task.name, 13, 600) + 8, y + ROW_H / 2, {
          px: 10,
          weight: 600,
          color: SUGGEST,
        });
      }
      grid.employees.forEach((emp, i) => drawBox(colX(i) + COL_W / 2, y + ROW_H / 2, ids.has(emp.id), suggested));
      // How many people hold it: a green number, or an amber dash when nobody does.
      text(ids.size > 0 ? String(ids.size) : "–", PAD + tableW - COUNT_W / 2, y + ROW_H / 2, {
        px: 12,
        weight: 800,
        color: ids.size > 0 ? OK : WARN,
        align: "center",
      });
      y += ROW_H;
      hline(y);
    }
  }

  // Footer: how many tasks each person holds
  ctx.fillStyle = HEAD_BG;
  ctx.fillRect(PAD, y, tableW, ROW_H);
  text(labels.totalRow, PAD + 12, y + ROW_H / 2, { px: 12, weight: 700, color: HEAD_INK });
  grid.employees.forEach((emp, i) => {
    const n = grid.tasks.filter((t) => ticked(t.taskId, t.employeeIds).includes(emp.id)).length;
    const cx = colX(i) + COL_W / 2;
    if (n > 0) {
      ctx.fillStyle = OK;
      ctx.beginPath();
      ctx.roundRect(cx - 12, y + ROW_H / 2 - 9, 24, 18, 9);
      ctx.fill();
    }
    text(String(n), cx, y + ROW_H / 2, { px: 12, weight: 800, color: n > 0 ? OK_INK : HEAD_INK, align: "center" });
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not create the image."))), "image/png");
  });
}
