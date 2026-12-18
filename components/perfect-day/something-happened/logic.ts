import { timeMs } from "@/lib/perfect-day/status";
import type { ReportItTemplate, ReportType, TaskCategory, TaskInstance } from "@/types/perfect-day.types";
import { REPORT_SOURCE_TYPE } from "@/lib/perfect-day/constants";
import { RECENT_LIMIT, WIDE_TYPE_COUNT } from "./constants";

/** What one click creates: a report, under one of its types when it has any. */
export interface ReportPick {
  template: ReportItTemplate;
  type: ReportType | null;
}

/** The reports of one area (category), in the server's order, the wide cards last. */
export interface Area {
  category: TaskCategory;
  templates: ReportItTemplate[];
}

/** Identifies a pick, to know which button is spinning. */
export const pickKey = (templateId: number, typeId?: number | null): string => `${templateId}:${typeId ?? ""}`;

/** "Cash pull · Pull", or the template name alone. */
/** A report with one type files under it without asking: the card is a single button. */
export const hasTypePicker = (template: ReportItTemplate): boolean => template.types.length > 1;

/** The one type a single-type report is filed under (it carries who must OK it); null for none or several. */
export const onlyType = (template: ReportItTemplate): ReportType | null => (template.types.length === 1 ? template.types[0] : null);

/** "Cash pull / drop · Pull"; a report with no picker reads as its name alone. */
export const pickLabel = (template: ReportItTemplate, type: ReportType | null): string =>
  type && hasTypePicker(template) ? `${template.name} · ${type.label}` : template.name;

const normalised = (text: string): string => text.trim().toLocaleLowerCase();

/** A template matches when its name, description or any type label contains the text. */
export function matchesTemplate(template: ReportItTemplate, query: string): boolean {
  const needle = normalised(query);
  if (needle === "") return true;
  const texts = [template.name, template.description ?? "", ...template.types.map((type) => type.label)];
  return texts.some((text) => normalised(text).includes(needle));
}

/** The templates that match the text; all of them for an empty text. */
export const filterTemplates = (templates: ReportItTemplate[], query: string): ReportItTemplate[] =>
  templates.filter((template) => matchesTemplate(template, query));

/** One framed section per category, in the order the server lists the reports. */
export function groupByArea(templates: ReportItTemplate[]): Area[] {
  const categories = [...new Set(templates.map((template) => template.category))];
  // Cards that span both columns go last, so the half-width ones pair up instead of leaving gaps.
  const isWide = (template: ReportItTemplate): number => (template.types.length >= WIDE_TYPE_COUNT ? 1 : 0);
  return categories.map((category) => ({
    category,
    templates: templates.filter((template) => template.category === category).sort((a, b) => isWide(a) - isWide(b)),
  }));
}

/**
 * What Enter picks: the first template on screen when it has no types, otherwise its only type,
 * or the only type whose label contains the text. Null when more than one would fit.
 */
export function firstMatchPick(templates: ReportItTemplate[], query: string): ReportPick | null {
  const needle = normalised(query);
  const [template] = templates;
  if (!template || needle === "") return null;
  if (!hasTypePicker(template)) return { template, type: onlyType(template) };
  const named = template.types.filter((type) => normalised(type.label).includes(needle));
  const candidates = named.length > 0 ? named : template.types;
  const [type] = candidates;
  return candidates.length === 1 && type ? { template, type } : null;
}

/** Reports filed from the picker that still stand (a cancelled one is gone). */
export const isLiveReport = (task: TaskInstance): boolean => task.source_type === REPORT_SOURCE_TYPE && task.status !== "cancelled";

const dueMs = (task: TaskInstance): number => timeMs(task.due_at) ?? 0;

/** Newest first. */
export const reportsNewestFirst = (tasks: readonly TaskInstance[]): TaskInstance[] =>
  tasks.filter(isLiveReport).sort((a, b) => dueMs(b) - dueMs(a) || b.id - a.id);

/** The pick a past report was made with, when it can still be made (template active, type active). */
function pickOf(task: TaskInstance, templates: ReportItTemplate[]): ReportPick | null {
  const template = templates.find((candidate) => candidate.id === task.template.id);
  if (!template) return null;
  if (!hasTypePicker(template)) return { template, type: onlyType(template) };
  if (!task.report_type) return null;
  const reportTypeId = task.report_type.id;
  const type = template.types.find((candidate) => candidate.id === reportTypeId);
  return type ? { template, type } : null;
}

/** "Used recently at this store": the latest distinct picks from these tasks. */
export function recentPicks(tasks: readonly TaskInstance[], templates: ReportItTemplate[]): ReportPick[] {
  const picks = reportsNewestFirst(tasks).flatMap((task) => pickOf(task, templates) ?? []);
  const distinct = picks.filter(
    (pick, index) => picks.findIndex((other) => pickKey(other.template.id, other.type?.id) === pickKey(pick.template.id, pick.type?.id)) === index,
  );
  return distinct.slice(0, RECENT_LIMIT);
}

/** The server's own message when there is one, otherwise the fallback. */
export const errorText = (err: unknown, fallback: string): string => (err instanceof Error && err.message ? err.message : fallback);
