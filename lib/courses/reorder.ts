import type { BuilderLesson } from "@/types/courses.types";

/** Lesson ids in the order learners follow them. */
export function orderedLessonIds(lessons: readonly BuilderLesson[]): number[] {
  return [...lessons].sort((a, b) => a.position - b.position).map((l) => l.id);
}

/** A new array with the item at `from` moved to `to` (indexes clamped; no change returns the same array). */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const list = [...items];
  if (from < 0 || from >= list.length) return list;
  const target = Math.max(0, Math.min(list.length - 1, to));
  if (target === from) return list;
  const [moved] = list.splice(from, 1);
  list.splice(target, 0, moved);
  return list;
}

export function sameOrder(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
