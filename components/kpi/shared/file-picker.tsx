"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FileImage, FileText, Paperclip, Play, X } from "lucide-react";
import { FILE_ACCEPT, MAX_FILE_MB, kindOf, problemWith, readableSize } from "@/lib/kpi/files";
import { cn } from "@/lib/utils";
import { KpiFieldError } from "./kpi-ui";

const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/**
 * Proof for a dispute. A file the server would refuse (wrong kind, over 50 MB) is
 * refused here, by name, before anybody waits for it to upload.
 */
export function FilePicker({
  id,
  files,
  onChange,
  error,
  disabled,
}: {
  id: string;
  files: File[];
  onChange: (files: File[]) => void;
  /** The server's own message about the files. */
  error?: string | null;
  disabled?: boolean;
}) {
  const t = useTranslations("kpi.files");
  const inputRef = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const [over, setOver] = useState(false);

  const add = (list: FileList | null) => {
    if (!list || disabled) return;
    const next = [...files];
    const problems: string[] = [];
    for (const file of Array.from(list)) {
      const problem = problemWith(file);
      if (problem) problems.push(t(`refused.${problem}`, { name: file.name, mb: MAX_FILE_MB }));
      else if (!next.some((picked) => sameFile(picked, file))) next.push(file);
    }
    setRefused(problems);
    if (next.length !== files.length) onChange(next);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label
        htmlFor={id}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          add(event.dataTransfer.files);
        }}
        className={cn(
          "flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-foreground/30 px-3.5 py-2.5 transition-colors duration-200",
          "hover:bg-muted/60 has-focus-visible:ring-2 has-focus-visible:ring-ring",
          over && "border-foreground bg-muted",
          disabled && "pointer-events-none opacity-60",
        )}
      >
        <Paperclip className="size-4.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0">
          <span className="block font-semibold">{t("add")}</span>
          <span className="block text-xs text-muted-foreground">{t("allowed", { mb: MAX_FILE_MB })}</span>
        </span>
        <input
          ref={inputRef}
          id={id}
          type="file"
          multiple
          accept={FILE_ACCEPT}
          disabled={disabled}
          className="sr-only"
          onChange={(event) => add(event.target.files)}
        />
      </label>

      {files.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {files.map((file) => (
            <li
              key={`${file.name}-${file.size}-${file.lastModified}`}
              className="flex min-w-0 items-center gap-3 rounded-lg border p-1.5 ps-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1"
            >
              <LocalThumb file={file} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium" title={file.name}>
                  {file.name}
                </span>
                <span className="block text-xs text-muted-foreground tabular-nums" dir="ltr">
                  {readableSize(file.size)}
                </span>
              </span>
              <button
                type="button"
                disabled={disabled}
                aria-label={t("remove", { name: file.name })}
                onClick={() => onChange(files.filter((other) => other !== file))}
                className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {refused.map((message) => (
        <KpiFieldError key={message}>{message}</KpiFieldError>
      ))}
      <KpiFieldError>{error}</KpiFieldError>
    </div>
  );
}

function LocalThumb({ file }: { file: File }) {
  const kind = kindOf(file.name, file.type);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (kind !== "image") return;
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file, kind]);

  const Icon = kind === "video" ? Play : kind === "pdf" ? FileText : FileImage;
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded bg-muted text-muted-foreground">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <Icon className="size-4" aria-hidden />
      )}
    </span>
  );
}
