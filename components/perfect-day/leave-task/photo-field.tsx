"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { PHOTO_ACCEPT, TOUCH_TARGET } from "./constants";
import { FieldError } from "./field-error";

interface PhotoFieldProps {
  file: File | null;
  error?: string | null;
  onChange: (file: File | null) => void;
}

/** One optional picture: from the camera or from the files, with a preview and a way to take it off. */
export function PhotoField({ file, error, onChange }: PhotoFieldProps) {
  const t = useTranslations("perfectDay.leaveTask.photo");
  const tOptional = useTranslations("perfectDay.leaveTask");
  const id = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const urlRef = useRef<string | null>(null);

  // The blob URL is made when the file is picked and let go when it is removed or the field goes away.
  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  const release = () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreview(null);
  };
  const pick = (input: HTMLInputElement) => {
    const picked = input.files?.[0] ?? null;
    // The same file picked twice in a row must still fire a change.
    input.value = "";
    if (!picked) return;
    release();
    urlRef.current = URL.createObjectURL(picked);
    setPreview({ file: picked, url: urlRef.current });
    onChange(picked);
  };
  const remove = () => {
    release();
    onChange(null);
  };
  const shown = preview && preview.file === file ? preview.url : null;

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">
        {t("label")} <span className="text-xs font-normal text-muted-foreground">{tOptional("optional")}</span>
      </p>
      {file && shown ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-2">
          {/* A local blob preview: next/image cannot optimise it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt={t("previewAlt")} className="size-16 shrink-0 rounded-md object-cover" />
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{file.name}</p>
          <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" onClick={remove}>
            <X className="size-4" aria-hidden="true" />
            <span className="sr-only">{t("remove")}</span>
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className={`${TOUCH_TARGET} flex-1 gap-1.5`} onClick={() => cameraRef.current?.click()}>
            <Camera aria-hidden="true" />
            {t("take")}
          </Button>
          <Button type="button" variant="outline" className={`${TOUCH_TARGET} flex-1 gap-1.5`} onClick={() => libraryRef.current?.click()}>
            <ImagePlus aria-hidden="true" />
            {t("choose")}
          </Button>
        </div>
      )}
      <input ref={cameraRef} type="file" accept={PHOTO_ACCEPT} capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.currentTarget)} />
      <input ref={libraryRef} type="file" accept={PHOTO_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.currentTarget)} />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
