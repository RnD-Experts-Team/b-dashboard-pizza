"use client";

import { ClipboardPen } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** The button's two sizes: the page's header, and the small card on top of the panels. */
const SIZE_CLASS = {
  page: { size: "sm", className: "h-8 gap-1.5 text-xs", icon: "size-3.5" },
  panel: { size: "xs", className: "", icon: "" },
} as const;

/** "Leave a task", the button that sits right next to "Something happened". */
export function LeaveTaskButton({ onClick, placement }: { onClick: () => void; placement: keyof typeof SIZE_CLASS }) {
  const t = useTranslations("perfectDay.leaveTask");
  const { size, className, icon } = SIZE_CLASS[placement];
  return (
    <Button type="button" variant="outline" size={size} className={className} onClick={onClick}>
      <ClipboardPen className={icon} aria-hidden="true" />
      {t("button")}
    </Button>
  );
}
