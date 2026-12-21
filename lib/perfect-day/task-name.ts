import type { TaskInstance } from "@/types/perfect-day.types";

/** A task's name: its own title when someone left it ("Leave a task"), else its template's name. */
export const taskName = (task: Pick<TaskInstance, "title" | "template">): string => task.title?.trim() || task.template.name;

/** Whether a manager left this task for the store or for one person. */
export const isLeftTask = (task: Pick<TaskInstance, "left_by">): boolean => !!task.left_by;
