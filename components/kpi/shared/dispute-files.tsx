"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, ExternalLink, FileImage, FileText, FileX, ImageOff, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { kindOf, safeFileUrl, type FileKind } from "@/lib/kpi/files";
import { cn } from "@/lib/utils";
import type { DisputeFile } from "@/types/kpi.types";
import { KPI_TONE } from "./kpi-ui";

interface ShownFile {
  id: number;
  name: string;
  kind: FileKind;
  /** null = the link we were sent can't be opened; the file is still named. */
  url: string | null;
}

type OpenableFile = ShownFile & { url: string };

const TILE =
  "group relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted text-muted-foreground outline-none transition-[scale,border-color] duration-200 hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring motion-safe:active:scale-95";

/** The proof of a dispute: photos and videos open here, a PDF opens in its own tab. */
export function DisputeFiles({ files, className }: { files: DisputeFile[]; className?: string }) {
  const t = useTranslations("kpi.files");
  const [open, setOpen] = useState<number | null>(null);

  const shown: ShownFile[] = files.map((file) => ({
    id: file.id,
    name: file.name || t("unnamed"),
    kind: kindOf(file.name, file.mime_type),
    url: safeFileUrl(file.url),
  }));
  // Browsers can't draw an iPhone HEIC photo, so it opens like a document.
  const viewable = shown.filter((file): file is OpenableFile => file.url !== null && (file.kind === "image" || file.kind === "video"));
  if (shown.length === 0) return null;

  return (
    <>
      <ul className={cn("flex flex-wrap gap-2", className)} aria-label={t("list", { count: shown.length })}>
        {shown.map((file) => {
          const index = viewable.findIndex((item) => item === file);
          return (
            <li key={file.id}>
              {index >= 0 ? (
                <button type="button" className={TILE} title={file.name} aria-label={t("open", { name: file.name })} onClick={() => setOpen(index)}>
                  {file.kind === "image" ? <Thumb file={viewable[index]} /> : <Play className="size-5 fill-current" aria-hidden />}
                </button>
              ) : file.url === null ? (
                <span className={cn(TILE, "opacity-60 hover:border-border")} title={t("noLink", { name: file.name })}>
                  <FileX className="size-5" aria-hidden />
                  <span className="sr-only">{t("noLink", { name: file.name })}</span>
                </span>
              ) : (
                <a
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={TILE}
                  title={file.name}
                  aria-label={t("openTab", { name: file.name })}
                >
                  {file.kind === "heic" ? <FileImage className="size-5" aria-hidden /> : <FileText className="size-5" aria-hidden />}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-card/90 px-1 text-center text-[10px] font-semibold text-foreground uppercase">
                    {file.name.split(".").pop()}
                  </span>
                </a>
              )}
            </li>
          );
        })}
      </ul>
      <FileViewer files={viewable} index={open} onIndex={setOpen} />
    </>
  );
}

function Thumb({ file }: { file: OpenableFile }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <ImageOff className="size-5" aria-hidden />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={file.url}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      className="size-full object-cover transition-[scale] duration-300 motion-safe:group-hover:scale-105"
    />
  );
}

function FileViewer({ files, index, onIndex }: { files: OpenableFile[]; index: number | null; onIndex: (index: number | null) => void }) {
  const t = useTranslations("kpi.files");
  const [brokenId, setBrokenId] = useState<number | null>(null);
  // The last file stays drawn while the viewer fades out.
  const [last, setLast] = useState(0);
  if (index !== null && index !== last) setLast(index);
  const at = index ?? last;
  const file = files[at];
  const step = (by: number) => {
    if (files[at + by]) onIndex(at + by);
  };
  return (
    <Dialog open={index !== null && file !== undefined} onOpenChange={(open) => !open && onIndex(null)}>
      <DialogContent
        className={cn("flex max-h-[calc(100dvh-2rem)] flex-col gap-3 overflow-hidden p-4 sm:max-w-3xl", KPI_TONE)}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") step(document.dir === "rtl" ? -1 : 1);
          if (event.key === "ArrowLeft") step(document.dir === "rtl" ? 1 : -1);
        }}
      >
        <DialogTitle className="truncate pe-8 text-base">{file?.name}</DialogTitle>
        <DialogDescription className="sr-only">{t("viewer")}</DialogDescription>
        {file && (
          <div key={file.id} className="grid min-h-0 flex-1 place-items-center overflow-hidden rounded-md bg-muted motion-safe:animate-in motion-safe:fade-in-0">
            {brokenId === file.id ? (
              <p className="flex flex-col items-center gap-2 px-6 py-16 text-center text-sm text-muted-foreground">
                <ImageOff className="size-6" aria-hidden />
                {t("cannotShow")}
              </p>
            ) : file.kind === "video" ? (
              <video src={file.url} controls playsInline className="max-h-[65dvh] w-full" onError={() => setBrokenId(file.id)} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={file.url} alt={file.name} className="max-h-[65dvh] max-w-full object-contain" onError={() => setBrokenId(file.id)} />
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" className="h-11" asChild>
            <a href={file?.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden />
              {t("newTab")}
            </a>
          </Button>
          {files.length > 1 && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="size-11" aria-label={t("previous")} disabled={at === 0} onClick={() => step(-1)}>
                <ChevronLeft className="rtl:rotate-180" aria-hidden />
              </Button>
              <span className="min-w-12 text-center text-sm tabular-nums">{t("position", { index: at + 1, total: files.length })}</span>
              <Button
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label={t("next")}
                disabled={at === files.length - 1}
                onClick={() => step(1)}
              >
                <ChevronRight className="rtl:rotate-180" aria-hidden />
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
