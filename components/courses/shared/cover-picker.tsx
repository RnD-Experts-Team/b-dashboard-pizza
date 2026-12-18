"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  COVER_ACCEPT,
  COVER_MAX_BYTES,
  COVER_TYPES_LABEL,
  coverProblem,
} from "@/lib/courses/cover";
import { formatBytes } from "@/lib/courses/format";

export interface CoverChoice {
  /** A newly picked image (always wins). */
  file: File | null;
  /** The saved cover is to be removed (only meaningful when there is one and no new file). */
  remove: boolean;
}

interface CoverPickerProps {
  value: CoverChoice;
  /** The cover the course has now (edit), if any. */
  existingUrl?: string | null;
  onChange: (next: CoverChoice) => void;
  disabled?: boolean;
  /** The server's own message about the cover (`cover` field of a 422). */
  serverError?: string | null;
}

/**
 * One cover image: drag it in, paste-free, click to browse. A picked file is
 * checked here (type, 5 MB) so the message comes before the round trip; the
 * server still checks the real content. The preview is a local object URL,
 * released when the file changes or the picker goes away.
 */
export function CoverPicker({ value, existingUrl, onChange, disabled, serverError }: CoverPickerProps) {
  const t = useTranslations("courses.cover");
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<"type" | "size" | null>(null);

  const previewUrl = useMemo(
    () => (value.file ? URL.createObjectURL(value.file) : null),
    [value.file],
  );
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const shown = previewUrl ?? (!value.remove && existingUrl ? existingUrl : null);

  const accept = (file: File | undefined) => {
    if (!file) return;
    const found = coverProblem(file);
    setProblem(found);
    if (!found) onChange({ file, remove: false });
  };

  const browse = () => !disabled && inputRef.current?.click();
  const message =
    problem === "type"
      ? t("errorType", { types: COVER_TYPES_LABEL })
      : problem === "size"
        ? t("errorSize", { size: formatBytes(COVER_MAX_BYTES) })
        : serverError;

  return (
    <div className="space-y-2" data-slot="cover-picker">
      {shown ? (
        <div className="space-y-2">
          <div className="relative aspect-video w-full max-w-sm overflow-hidden rounded-lg border bg-muted/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shown} alt={t("alt")} className="h-full w-full object-contain" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={browse}>
              <RefreshCw className="me-1.5 h-3.5 w-3.5" />
              {t("replace")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => {
                setProblem(null);
                // Dropping a freshly picked file goes back to the saved cover (if any);
                // removing the saved one is a separate, explicit choice.
                onChange(value.file ? { file: null, remove: false } : { file: null, remove: true });
              }}
            >
              <Trash2 className="me-1.5 h-3.5 w-3.5" />
              {t("remove")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled}
            onClick={browse}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !disabled) {
                e.preventDefault();
                browse();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!disabled) accept(e.dataTransfer.files[0]);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-3 py-6 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              dragging ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <ImagePlus className="h-5 w-5 text-muted-foreground" aria-hidden />
            <p className="text-xs font-medium">{t("drop")}</p>
            <p className="text-[11px] text-muted-foreground">
              {t("limits", { types: COVER_TYPES_LABEL, size: formatBytes(COVER_MAX_BYTES) })}
            </p>
          </div>
          {value.remove && existingUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => onChange({ file: null, remove: false })}
            >
              <Undo2 className="me-1.5 h-3.5 w-3.5" />
              {t("keep")}
            </Button>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={COVER_ACCEPT}
        className="hidden"
        onChange={(e) => {
          accept(e.target.files?.[0]);
          // Same file picked again must fire `change` again.
          e.target.value = "";
        }}
      />

      {message && (
        <p role="alert" className="text-[11px] text-destructive animate-in fade-in-0">
          {message}
        </p>
      )}
    </div>
  );
}
