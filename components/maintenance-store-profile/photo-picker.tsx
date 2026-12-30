"use client";

import { useCallback, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** What the API takes for one photo. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** A picked file that is not uploaded yet. */
function FilePreview({ file, className }: { file: File; className: string }) {
  const show = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return;
      const url = URL.createObjectURL(file);
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [file],
  );
  // eslint-disable-next-line @next/next/no-img-element -- a local file
  return <img ref={show} alt={file.name} className={className} />;
}

/** Photos to send with a form: pick, see, take out. `wide` is one large photo. */
export function PhotoPicker({
  id,
  files,
  onChange,
  wide = false,
  currentUrl = null,
  onRemoveCurrent,
}: {
  id: string;
  files: File[];
  onChange: (files: File[]) => void;
  wide?: boolean;
  /** The saved photo, shown until another is picked. */
  currentUrl?: string | null;
  onRemoveCurrent?: () => void;
}) {
  const t = useTranslations("maintenanceSystem");
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const size = wide ? "aspect-[16/7] w-full" : "h-20 w-20";
  const photo = cn(size, "rounded-md border object-cover");
  const filled = files.length > 0 || Boolean(currentUrl);

  const removeButton = (label: string, onClick: () => void) => (
    <Button
      type="button"
      size="icon"
      variant="secondary"
      className={cn("absolute shadow", wide ? "end-2 top-2 h-8 w-8" : "-end-2 -top-2 h-6 w-6 rounded-full")}
      onClick={onClick}
      aria-label={label}
    >
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </Button>
  );

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple={!wide}
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!picked.length) return;
          const tooBig = picked.some((f) => f.size > MAX_PHOTO_BYTES);
          setError(tooBig ? t("storeProfile.photoTooBig") : null);
          if (!tooBig) onChange(wide ? picked.slice(0, 1) : [...files, ...picked]);
        }}
      />
      <div className="flex flex-wrap gap-3">
        {files.map((file, i) => (
          <div key={`${file.name}-${file.lastModified}-${i}`} className={cn("relative", wide && "w-full")}>
            <FilePreview file={file} className={photo} />
            {removeButton(t("storeProfile.removePhotoNamed", { name: file.name }), () => onChange(files.filter((_, at) => at !== i)))}
          </div>
        ))}
        {files.length === 0 && currentUrl && (
          <div className={cn("relative", wide && "w-full")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- upload URLs from the API, any host */}
            <img src={currentUrl} alt={t("storeProfile.storePhoto")} className={photo} />
            {onRemoveCurrent && removeButton(t("storeProfile.removePhoto"), onRemoveCurrent)}
          </div>
        )}
        {(!wide || !filled) && (
          <button
            id={id}
            type="button"
            onClick={() => inputRef.current?.click()}
            className={cn(
              size,
              "flex flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            )}
          >
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
            {wide ? t("storeProfile.addPhoto") : t("common.add")}
          </button>
        )}
      </div>
      {wide && filled && (
        <Button id={id} type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
          {t("storeProfile.changePhoto")}
        </Button>
      )}
      {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
