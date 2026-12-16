import type { AssignmentGrid } from "@/types/cleaning.types";
import { groupByFrequency, type AssignmentDraft } from "./assignments";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Assign grid → PNG (browser only).                                          */
/*                                                                            */
/*  Drawn straight onto a canvas from the DRAFT rather than screenshotting the */
/*  page: the picture is always the same sheet (full names, every task — not   */
/*  only the filtered ones, not the part that is scrolled into view), whatever  */
/*  theme or width the manager is looking at. WHITE sheet, calm soft colours   */
/*  and bold text so it prints and reads well (user-requested 2026-12-16: the  */
/*  dark version was "not clear"): soft blue title, a pastel tint per          */
/*  frequency, planned = green box on a light-green cell, suggested = blue.    */
/*  Literal hex on purpose: a canvas cannot read the app's theme tokens.       */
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
const PAD = 36;
const NAME_PX = 28; // employee names
const TASK_PX = 46; // task names
const ROW_H = 72;
const BAND_H = 58;
const NAME_LINE_H = 32;
const COUNT_W = 84;
const BOX = 38;

const INK = "#0b1220";
const MUTED = "#334155";
const BOARD = "#ffffff";
const ROW_B = "#eef2f7";
const LINE = "#94a3b8";
const COL_LINE = "#b6c2d2";
const TITLE_BG = "#1f3b63"; // deep calm blue
const TITLE_INK = "#ffffff";
const TITLE_SUB = "#cfe0f5";
const HEAD_BG = "#d5dfec";
const OK = "#2f8f6b"; // planned
const OK_CELL = "#bfe3d0";
const SUGGEST = "#3b78c4"; // suggested, not saved yet
const SUGGEST_CELL = "#c6dcf4";
const SUGGEST_EDGE = "#1d4f91";
const WARN = "#b45309"; // nobody on this task
const BOX_LINE = "#334155";

/** A calm mid-tone per frequency band: [background, text]. */
const BAND_STYLE: Record<string, [string, string]> = {
  daily: ["#3f6fa8", "#ffffff"],
  hourly: ["#7459a8", "#ffffff"],
  weekly: ["#2f8566", "#ffffff"],
  monthly: ["#b9731a", "#ffffff"],
};
const BAND_FALLBACK: [string, string] = ["#475569", "#ffffff"];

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
    760,
    Math.max(
      240,
      ...grid.tasks.map((t) => measure(t.name, TASK_PX, 800) + (t.copiedFrom != null ? measure(labels.suggested, 26, 800) + 32 : 0)),
      measure(labels.totalRow, 32, 800)
    ) + 32
  );
  // Columns are only as wide as the longest WORD of any name needs (names wrap
  // onto several lines), so the text can be as large as possible for the width.
  const COL_W = Math.max(
    120,
    ...grid.employees.flatMap((e) => e.name.split(/\s+/).map((w) => measure(w, NAME_PX, 800))).map((w) => w + 20)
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
  const nameLines = grid.employees.map((e) => wrap(e.name, NAME_PX, 800, COL_W - 12));
  const headH = Math.max(1, ...nameLines.map((l) => l.length)) * NAME_LINE_H + 36;

  const bands = groups.length > 1 ? groups.length : 0;
  const bodyH = grid.tasks.length * ROW_H + bands * BAND_H;
  const tableW = taskColW + grid.employees.length * COL_W + COUNT_W;
  const titleH = 124;
  const width = Math.max(tableW, measure(labels.title, 46, 800)) + PAD * 2;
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
  const hline = (y: number, color = LINE) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, Math.round(y) + 0.5);
    ctx.lineTo(PAD + tableW, Math.round(y) + 0.5);
    ctx.stroke();
  };
  const vline = (x: number, y1: number, y2: number) => {
    ctx.strokeStyle = COL_LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, y1);
    ctx.lineTo(Math.round(x) + 0.5, y2);
    ctx.stroke();
  };
  const colX = (i: number) => PAD + taskColW + i * COL_W;

  // Title block — a soft blue band over the table's width
  ctx.fillStyle = TITLE_BG;
  ctx.beginPath();
  ctx.roundRect(PAD, PAD, tableW, titleH - 6, [10, 10, 0, 0]);
  ctx.fill();
  text(labels.title, PAD + 24, PAD + 40, { px: 46, weight: 800, color: TITLE_INK });
  text(labels.subtitle, PAD + 24, PAD + 86, { px: 26, weight: 700, color: TITLE_SUB });

  // Header: each person's full name, horizontal, wrapped inside its own column
  const headTop = PAD + titleH;
  ctx.fillStyle = HEAD_BG;
  ctx.fillRect(PAD, headTop, tableW, headH);
  text(labels.taskColumn, PAD + 20, headTop + headH - 22, { px: 30, weight: 800, color: MUTED });
  grid.employees.forEach((emp, i) => {
    const lines = nameLines[i];
    const x = colX(i) + COL_W / 2;
    // bottom-aligned block: the last line sits just above the header's edge
    lines.forEach((line, k) => {
      const y = headTop + headH - 22 - (lines.length - 1 - k) * NAME_LINE_H;
      text(line, x, y, { px: NAME_PX, weight: 800, color: INK, align: "center" });
    });
  });
  hline(headTop + headH, "#475569");

  // Body
  let y = headTop + headH;
  const bodyTop = y;
  const drawBox = (cx: number, cy: number, on: boolean, dashed: boolean) => {
    const x = cx - BOX / 2;
    const top = cy - BOX / 2;
    ctx.beginPath();
    ctx.roundRect(x, top, BOX, BOX, 9);
    if (on) {
      // planned = solid green, suggested (not saved yet) = blue with a dashed edge
      ctx.fillStyle = dashed ? SUGGEST : OK;
      ctx.fill();
      if (dashed) {
        ctx.strokeStyle = SUGGEST_EDGE;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x + 9.5, top + 19.5);
      ctx.lineTo(x + 16, top + 26.5);
      ctx.lineTo(x + 28.5, top + 11);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = BOX_LINE;
      ctx.lineWidth = 3;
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
      text(name, PAD + 20, y + BAND_H / 2, { px: 34, weight: 800, color: bandInk });
      text(labels.groupCount(group.tasks.length), PAD + 20 + measure(name, 34, 800) + 18, y + BAND_H / 2, {
        px: 27,
        weight: 700,
        color: bandInk,
      });
      y += BAND_H;
    }
    for (const task of group.tasks) {
      const ids = new Set(ticked(task.taskId, task.employeeIds));
      const suggested = task.copiedFrom != null;
      if (rowNo++ % 2 === 1) {
        ctx.fillStyle = ROW_B;
        ctx.fillRect(PAD, y, tableW, ROW_H);
      }
      // a planned cell gets a soft tint so the eye finds it without reading boxes
      grid.employees.forEach((emp, i) => {
        if (!ids.has(emp.id)) return;
        ctx.fillStyle = suggested ? SUGGEST_CELL : OK_CELL;
        ctx.fillRect(colX(i), y, COL_W, ROW_H);
      });
      text(task.name, PAD + 20, y + ROW_H / 2, { px: TASK_PX, weight: 800 });
      if (suggested) {
        text(labels.suggested, PAD + 20 + measure(task.name, TASK_PX, 800) + 16, y + ROW_H / 2, {
          px: 26,
          weight: 800,
          color: SUGGEST_EDGE,
        });
      }
      grid.employees.forEach((emp, i) => drawBox(colX(i) + COL_W / 2, y + ROW_H / 2, ids.has(emp.id), suggested));
      // How many people hold it: a green number, or an amber dash when nobody does.
      text(ids.size > 0 ? String(ids.size) : "–", PAD + tableW - COUNT_W / 2, y + ROW_H / 2, {
        px: 38,
        weight: 800,
        color: ids.size > 0 ? OK : WARN,
        align: "center",
      });
      y += ROW_H;
      hline(y, COL_LINE);
    }
  }

  // Column guide lines through the whole body
  for (let i = 0; i <= grid.employees.length; i++) vline(colX(i), bodyTop, y);
  vline(PAD + tableW - COUNT_W, bodyTop, y);

  // Footer: how many tasks each person holds
  ctx.fillStyle = HEAD_BG;
  ctx.fillRect(PAD, y, tableW, ROW_H);
  hline(y, "#475569");
  text(labels.totalRow, PAD + 20, y + ROW_H / 2, { px: 32, weight: 800, color: MUTED });
  grid.employees.forEach((emp, i) => {
    const n = grid.tasks.filter((t) => ticked(t.taskId, t.employeeIds).includes(emp.id)).length;
    const cx = colX(i) + COL_W / 2;
    if (n > 0) {
      ctx.fillStyle = OK;
      ctx.beginPath();
      ctx.roundRect(cx - 26, y + ROW_H / 2 - 20, 52, 40, 20);
      ctx.fill();
    }
    text(String(n), cx, y + ROW_H / 2, { px: 28, weight: 800, color: n > 0 ? "#ffffff" : MUTED, align: "center" });
  });
  // frame
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(PAD + 0.5, PAD + 0.5, tableW - 1, height - PAD * 2 - 1);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not create the image."))), "image/png");
  });
}
