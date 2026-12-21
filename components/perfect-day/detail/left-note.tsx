"use client";

import { NotebookPen, UserRound, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { isLeftTask } from "@/lib/perfect-day/task-name";
import type { TaskInstance } from "@/types/perfect-day.types";
import { HelpItems } from "../help-items";

/**
 * A task someone left ("Leave a task"): what they wrote, who left it and who it is for, and the
 * pictures they left with it. Nothing for every other task.
 */
export function LeftNote({ task }: { task: TaskInstance }) {
  const t = useTranslations("perfectDay.left");
  if (!isLeftTask(task)) return null;
  const details = task.details?.trim() ?? "";
  const files = task.files ?? [];
  const ForIcon = task.left_for ? UserRound : Users;

  return (
    <div className="space-y-2 border-t border-border/60 px-3 py-2.5">
      {details && <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">{details}</p>}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <NotebookPen className="size-3 shrink-0" aria-hidden="true" />
          {t("by", { name: task.left_by?.name ?? "" })}
        </span>
        <span className="inline-flex items-center gap-1">
          <ForIcon className="size-3 shrink-0" aria-hidden="true" />
          {task.left_for ? t("for", { name: task.left_for.name }) : t("forStore")}
        </span>
      </p>
      {files.length > 0 && <HelpItems items={files} />}
    </div>
  );
}
