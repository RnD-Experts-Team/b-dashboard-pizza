"use client";

import { useCallback } from "react";
import { ArrowUpRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { actionTarget } from "@/lib/announcements/action";
import { cn } from "@/lib/utils";
import type { Announcement } from "@/types/announcement.types";

type ActionFields = Pick<Announcement, "action_label" | "action_url">;

/** Opens an announcement's button: an app path in this app (with the locale), an https link in a new tab. */
export function useOpenAnnouncementAction() {
  const router = useRouter();
  const locale = useLocale();
  return useCallback(
    (url: string) => {
      const target = actionTarget(url, locale);
      if (!target) return;
      if (target.external) {
        window.open(target.href, "_blank", "noopener,noreferrer");
        return;
      }
      router.push(target.href);
    },
    [router, locale],
  );
}

export interface AnnouncementActionButtonProps {
  announcement: ActionFields;
  /**
   * Replaces the default "open the link" press (the popup uses it to apply the
   * same lock as "Got it" and to mark the post seen first).
   */
  onPress?: (open: () => void) => void;
  /** The composer's preview: drawn, never followed. */
  preview?: boolean;
  disabled?: boolean;
  /** Looks and reads as unavailable while still taking the press (the popup's lock explains itself on press). */
  ariaDisabled?: boolean;
  size?: "sm" | "default";
  variant?: "default" | "outline";
  className?: string;
}

/** The primary button of a post that carries one. Nothing when there is no link. */
export function AnnouncementActionButton({
  announcement,
  onPress,
  preview = false,
  disabled = false,
  ariaDisabled = false,
  size = "sm",
  variant = "default",
  className,
}: AnnouncementActionButtonProps) {
  const t = useTranslations("announcements.post");
  const open = useOpenAnnouncementAction();
  const url = announcement.action_url;
  if (!url) return null;

  const label = announcement.action_label?.trim() || t("open");
  const run = () => open(url);

  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      disabled={disabled}
      aria-disabled={ariaDisabled || undefined}
      title={label}
      onClick={() => {
        if (preview) return;
        if (onPress) onPress(run);
        else run();
      }}
      className={cn("min-w-0 max-w-full gap-1.5", className)}
    >
      <span className="min-w-0 truncate">{label}</span>
      <ArrowUpRight aria-hidden className="rtl:-scale-x-100" />
    </Button>
  );
}
