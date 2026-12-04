"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Download, Inbox, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { AnnouncementError } from "@/lib/announcements/errors";
import type { ReportPageMeta } from "@/types/announcement.types";
import { AnnouncementErrorAlert } from "../shared/announcement-error-alert";

export interface ReportColumn<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Extra classes for the header and the cells (widths, alignment). */
  className?: string;
  /** Hidden below `sm` (its value is usually repeated under the name there). */
  hideOnMobile?: boolean;
}

export interface ReportTableProps<T> {
  /** For screen readers: what the table lists. */
  caption: string;
  columns: ReportColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  meta: ReportPageMeta;
  loading: boolean;
  error: AnnouncementError | null;
  onRetry: () => void;
  onPage: (page: number) => void;
  onDownload: () => void;
  downloading: boolean;
  emptyText: string;
  /** Controls shown above the table on the right (e.g. the voters' option filter). */
  toolbar?: ReactNode;
}

/**
 * One report list: its total, a CSV download, the rows of the current page and
 * a pager. Only this table's rows change when it moves to another page.
 * Narrow screens scroll the table sideways inside its box, never the page.
 */
export function ReportTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  meta,
  loading,
  error,
  onRetry,
  onPage,
  onDownload,
  downloading,
  emptyText,
  toolbar,
}: ReportTableProps<T>) {
  const t = useTranslations("announcements.reports.table");
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  const hasRows = rows.length > 0;

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {t("total", { count: meta.total, formatted: number.format(meta.total) })}
        </p>
        {toolbar}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={downloading || meta.total === 0}
          onClick={onDownload}
        >
          {downloading ? (
            <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <Download aria-hidden />
          )}
          {t("csv")}
        </Button>
      </div>

      {error && <AnnouncementErrorAlert error={error} onRetry={onRetry} compact />}

      <div className="relative min-w-0 overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[28rem] text-sm sm:min-w-0">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-muted/50 text-start">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    "px-3 py-2 text-start text-[11px] font-semibold tracking-wider text-muted-foreground uppercase",
                    column.hideOnMobile && "hidden sm:table-cell",
                    column.className,
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          {/* Keyed by the page and its first row: a new page (or a new filter)
              remounts the rows, so they fade in instead of snapping. */}
          <tbody
            key={`${meta.current_page}:${hasRows ? rowKey(rows[0]) : "none"}`}
            className={cn(
              "divide-y transition-opacity duration-200 animate-in fade-in-0 motion-reduce:animate-none motion-reduce:transition-none",
              loading && hasRows && "opacity-60",
            )}
          >
            {loading && !hasRows &&
              Array.from({ length: 4 }, (_, i) => (
                <tr key={`s${i}`}>
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn("px-3 py-2.5", column.hideOnMobile && "hidden sm:table-cell")}
                    >
                      <Skeleton className="h-4 w-3/4" />
                    </td>
                  ))}
                </tr>
              ))}
            {rows.map((row) => (
              <tr key={rowKey(row)} className="align-top">
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      "min-w-0 px-3 py-2.5",
                      column.hideOnMobile && "hidden sm:table-cell",
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {!loading && !hasRows && !error && (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-muted-foreground animate-in fade-in-0 motion-reduce:animate-none">
            <Inbox className="size-6 opacity-60" aria-hidden />
            <p className="text-sm">{emptyText}</p>
          </div>
        )}
      </div>

      {meta.last_page > 1 && (
        <nav
          aria-label={t("pager", { caption })}
          className="flex min-w-0 flex-wrap items-center justify-between gap-2"
        >
          <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
            {t("page", { page: meta.current_page, last: meta.last_page })}
          </p>
          <div className="flex items-center gap-1.5">
            {loading && <Loader2 className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1"
              disabled={loading || meta.current_page <= 1}
              onClick={() => onPage(meta.current_page - 1)}
            >
              <ChevronLeft className="rtl:-scale-x-100" aria-hidden />
              {t("previous")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1"
              disabled={loading || meta.current_page >= meta.last_page}
              onClick={() => onPage(meta.current_page + 1)}
            >
              {t("next")}
              <ChevronRight className="rtl:-scale-x-100" aria-hidden />
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}
