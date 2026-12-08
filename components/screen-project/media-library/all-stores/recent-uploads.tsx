"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, Film, Image as ImageIcon, Loader2, Star, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { formatTimestamp } from "@/lib/utils/date-display";
import type { LibraryMedia, MediaBroadcast } from "@/types/screen-media-library.types";

interface RecentUploadsProps {
  broadcasts: MediaBroadcast[];
  storeLabel: (storeNumber: string) => string;
  mediaOf: (broadcastId: number) => LibraryMedia[];
  busyIds: Set<number>;
  onSetPrimary: (ids: number[]) => void;
  onDelete: (ids: number[]) => void;
}

/**
 * The uploads sent to the stores shown: how far the server's copying has gone, which stores
 * failed and why, and "everywhere" actions over every copy still on a screen.
 */
export function RecentUploads({ broadcasts, storeLabel, mediaOf, busyIds, onSetPrimary, onDelete }: RecentUploadsProps) {
  const t = useTranslations("screenMediaLibrary");

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="font-heading text-base font-semibold">{t("recentTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {broadcasts.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">{t("recentEmpty")}</p>
        ) : (
          <ul className="divide-y">
            {broadcasts.map((b) => (
              <UploadRow
                key={b.id}
                broadcast={b}
                copies={mediaOf(b.id)}
                storeLabel={storeLabel}
                busyIds={busyIds}
                onSetPrimary={onSetPrimary}
                onDelete={onDelete}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

interface UploadRowProps extends Omit<RecentUploadsProps, "broadcasts" | "mediaOf"> {
  broadcast: MediaBroadcast;
  copies: LibraryMedia[];
}

function UploadRow({ broadcast: b, copies, storeLabel, busyIds, onSetPrimary, onDelete }: UploadRowProps) {
  const t = useTranslations("screenMediaLibrary");
  const copying = b.status === "pending" || b.status === "copying";
  const ids = copies.map((m) => m.id);
  const busy = ids.some((id) => busyIds.has(id));
  const allPrimary = copies.length > 0 && copies.every((m) => m.is_primary);
  const TypeIcon = b.type === "video" ? Film : ImageIcon;
  const fileName = b.file_name ?? `#${b.id}`;

  return (
    <li className="flex flex-col gap-2 px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
          <TypeIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium">{fileName}</span>
            {allPrimary && <Badge variant="secondary">{t("primaryBadge")}</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            {[b.created_at ? formatTimestamp(b.created_at) : null, b.user_name ? t("by", { name: b.user_name }) : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="flex items-center gap-1.5 text-xs">
            {copying && (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" aria-hidden="true" />
                <span className="tabular-nums text-muted-foreground">
                  {t("statusCopying", { done: b.stores_done.length, total: b.stores.length })}
                </span>
              </>
            )}
            {b.status === "failed" && <span className="text-destructive">{t("statusFailed")}</span>}
            {b.status === "done" && (
              <span className="tabular-nums text-muted-foreground">
                {t("statusDone", { count: b.stores.length })} · {t("copiesLeft", { count: copies.length })}
              </span>
            )}
          </p>
          {b.failures.map((f, i) => (
            <p key={i} className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              {f.store ? `${storeLabel(f.store)}: ${f.error}` : f.error}
            </p>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:ps-4">
        <Button
          variant="outline"
          size="sm"
          disabled={copying || busy || copies.length === 0 || allPrimary}
          onClick={() => onSetPrimary(ids)}
        >
          <Star className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {t("makePrimaryEverywhere")}
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm" disabled={copying || busy || copies.length === 0} className="text-destructive">
              <Trash2 className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("deleteEverywhere")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("deleteEverywhereTitle")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("deleteEverywhereBody", { file: fileName, count: copies.length })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                onClick={() => onDelete(ids)}
              >
                {t("delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </li>
  );
}
