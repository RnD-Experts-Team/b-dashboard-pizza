"use client";

import { Check, Download, File as FileIcon, FileSpreadsheet, FileText } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { attachmentKind, type AttachmentKind } from "@/lib/announcements/attachments";
import { formatBytes, safeMediaUrl } from "@/lib/announcements/media";
import type { AnnouncementAttachment } from "@/types/announcement.types";

/** Icon and colour per kind of file (the colours are the usual PDF red, Word blue, Excel green). */
const KIND_STYLE: Record<AttachmentKind, { icon: typeof FileText; tile: string }> = {
  pdf: { icon: FileText, tile: "bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-400" },
  word: { icon: FileText, tile: "bg-sky-500/15 text-sky-600 dark:bg-sky-500/20 dark:text-sky-400" },
  excel: {
    icon: FileSpreadsheet,
    tile: "bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400",
  },
  other: { icon: FileIcon, tile: "bg-muted text-muted-foreground" },
};

/** The little file-type tile, shared with the composer's file rows. */
export function AttachmentIcon({
  name,
  mimeType,
  className,
}: {
  name: string;
  mimeType?: string | null;
  className?: string;
}) {
  const { icon: Icon, tile } = KIND_STYLE[attachmentKind({ name, mime_type: mimeType })];
  return (
    <span
      aria-hidden
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", tile, className)}
    >
      <Icon className="size-4" />
    </span>
  );
}

export interface AnnouncementAttachmentsProps {
  attachments: readonly AnnouncementAttachment[];
  /**
   * The forced popup is waiting for the required files: they get a "Required"
   * tag, and a check once they were opened. Leave off everywhere else.
   */
  gate?: boolean;
  /** Ids of the files opened so far (only with `gate`). */
  downloadedIds?: ReadonlySet<number>;
  /** A file's link was opened (clicked, middle-clicked or opened with the keyboard). */
  onDownload?: (id: number) => void;
  /** The composer's live preview: the links are shown but do nothing. */
  preview?: boolean;
  className?: string;
}

/**
 * The files attached to an announcement, one row each: type icon, name, size
 * and a download link. Used by the popup, the feed post and the composer's preview.
 */
export function AnnouncementAttachments({
  attachments,
  gate = false,
  downloadedIds,
  onDownload,
  preview = false,
  className,
}: AnnouncementAttachmentsProps) {
  const t = useTranslations("announcements.attachments");
  const locale = useLocale();

  if (attachments.length === 0) return null;

  return (
    <ul data-slot="announcement-attachments" aria-label={t("title")} className={cn("space-y-1.5", className)}>
      {attachments.map((file) => {
        const href = safeMediaUrl(file.url);
        const required = gate && file.download_required;
        const done = required && (downloadedIds?.has(file.id) ?? false);
        const size = formatBytes(file.size_bytes, locale);

        return (
          <li
            key={file.id}
            className="flex min-w-0 items-center gap-2.5 rounded-lg border bg-muted/30 px-2.5 py-2"
          >
            <AttachmentIcon name={file.name} mimeType={file.mime_type} />

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={file.name}>
                {file.name}
              </p>
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {size && <span className="tabular-nums">{size}</span>}
                {required && !done && (
                  <span className="font-medium text-amber-700 dark:text-amber-400">{t("required")}</span>
                )}
                {done && (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                    <Check className="size-3" aria-hidden />
                    {t("downloaded")}
                  </span>
                )}
              </p>
            </div>

            {href ? (
              <Button
                asChild
                variant="outline"
                size="icon-sm"
                className="shrink-0"
                inert={preview || undefined}
              >
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={file.name}
                  onClick={() => onDownload?.(file.id)}
                  onAuxClick={(event) => {
                    if (event.button === 1) onDownload?.(file.id);
                  }}
                >
                  <Download aria-hidden />
                  <span className="sr-only">{t("download", { name: file.name })}</span>
                </a>
              </Button>
            ) : (
              <Button type="button" variant="outline" size="icon-sm" disabled className="shrink-0">
                <Download aria-hidden />
                <span className="sr-only">{t("download", { name: file.name })}</span>
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
