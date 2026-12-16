"use client";

import { useEffect, useId, useRef } from "react";
import { Info, Paperclip, RefreshCw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES } from "@/lib/announcements/attachments";
import { formatBytes } from "@/lib/announcements/media";
import { attachmentKey, type FormAttachment } from "@/lib/announcements/payload";
import { useAttachmentUploads } from "@/lib/hooks/use-announcement-attachments-upload";
import { AttachmentIcon } from "../display/announcement-attachments";
import { useAnnouncementErrorText } from "../shared/announcement-error-alert";

export interface AttachmentsFieldProps {
  value: FormAttachment[];
  onChange: (value: FormAttachment[]) => void;
  /**
   * "Must be read before Got it" is on. Off: the "Must download" switches keep
   * their value but are disabled, because the rule doesn't apply.
   */
  requireReading: boolean;
  /** True while a file is uploading: the form's Save waits. */
  onBusyChange?: (busy: boolean) => void;
  /** The backend's message for `attachments.*` (a 422 on save), shown inline. */
  error?: string | null;
  disabled?: boolean;
  id?: string;
}

/**
 * The files attached to an announcement: "Add file" (several at once), then one
 * row per file with its type icon, name, size, a "Must download" switch and a
 * remove button. A file that is still uploading shows its progress (with
 * Cancel); one that failed shows the reason with Retry.
 */
export function AttachmentsField({
  value,
  onChange,
  requireReading,
  onBusyChange,
  error,
  disabled = false,
  id,
}: AttachmentsFieldProps) {
  const t = useTranslations("announcements.attachments");
  const locale = useLocale();
  const errorText = useAnnouncementErrorText();
  const uid = useId();

  // Uploads finish at different times: always add to the latest list.
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const commit = (next: FormAttachment[]) => {
    valueRef.current = next;
    onChange(next);
  };

  const uploads = useAttachmentUploads((result, file) => {
    commit([
      ...valueRef.current,
      {
        source: "new",
        path: result.path,
        name: result.name || file.name,
        mimeType: result.mime_type || file.type,
        sizeBytes: result.size_bytes || file.size,
        url: result.url,
        // The server's default for a new file is "not required".
        downloadRequired: false,
      },
    ]);
  });

  const onBusyRef = useRef(onBusyChange);
  useEffect(() => {
    onBusyRef.current = onBusyChange;
  }, [onBusyChange]);
  useEffect(() => {
    onBusyRef.current?.(uploads.isBusy);
  }, [uploads.isBusy]);
  useEffect(() => () => onBusyRef.current?.(false), []);

  const inputRef = useRef<HTMLInputElement>(null);
  const hasRows = value.length > 0 || uploads.rows.length > 0;

  const setRequired = (index: number, downloadRequired: boolean) =>
    commit(valueRef.current.map((a, i) => (i === index ? { ...a, downloadRequired } : a)));
  const remove = (index: number) => commit(valueRef.current.filter((_, i) => i !== index));

  return (
    <div id={id} data-slot="attachments-field" className="space-y-2.5">
      <input
        ref={inputRef}
        type="file"
        accept={DOCUMENT_ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          const input = event.currentTarget;
          const files = Array.from(input.files ?? []);
          input.value = "";
          if (files.length) uploads.add(files);
        }}
      />

      {hasRows && (
        <ul className="space-y-1.5">
          {value.map((file, index) => {
            const switchId = `${uid}-required-${attachmentKey(file)}`;
            return (
              <li
                key={attachmentKey(file)}
                className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2 rounded-lg border bg-muted/30 px-2.5 py-2"
              >
                <AttachmentIcon name={file.name} mimeType={file.mimeType} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium" title={file.name}>
                    {file.name}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatBytes(file.sizeBytes, locale)}
                  </p>
                </div>
                <div className="ms-auto flex items-center gap-2">
                  <Label
                    htmlFor={switchId}
                    className="cursor-pointer text-xs font-normal text-muted-foreground"
                  >
                    {t("mustDownload")}
                  </Label>
                  <Switch
                    id={switchId}
                    checked={file.downloadRequired}
                    onCheckedChange={(checked) => setRequired(index, checked)}
                    disabled={disabled || !requireReading}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    onClick={() => remove(index)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <X aria-hidden />
                    <span className="sr-only">{t("remove", { name: file.name })}</span>
                  </Button>
                </div>
              </li>
            );
          })}

          {uploads.rows.map((row) => (
            <li
              key={row.key}
              role={row.state === "error" ? "alert" : "status"}
              className="space-y-2 rounded-lg border bg-muted/30 px-2.5 py-2"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <AttachmentIcon name={row.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={row.name}>
                    {row.name}
                  </p>
                  {row.state === "error" && row.error ? (
                    <p className="text-xs break-words text-destructive">{errorText(row.error)}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {t("uploading", { percent: row.percent, size: formatBytes(row.size, locale) })}
                    </p>
                  )}
                </div>
                {row.state === "error" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => uploads.retry(row.key)}
                    className="gap-1.5"
                  >
                    <RefreshCw aria-hidden />
                    {t("retry")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => uploads.cancel(row.key)}
                  className="text-muted-foreground"
                >
                  <X aria-hidden />
                  <span className="sr-only">
                    {row.state === "error"
                      ? t("dismiss", { name: row.name })
                      : t("cancel", { name: row.name })}
                  </span>
                </Button>
              </div>
              {row.state === "uploading" && (
                <Progress value={row.percent} aria-label={t("uploadingLabel")} className="h-1.5" />
              )}
            </li>
          ))}
        </ul>
      )}

      {/* The switches keep their value when reading isn't required, so say why they are off. */}
      {value.length > 0 && !requireReading && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0">{t("notRequiredNote")}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="gap-1.5"
        >
          <Paperclip aria-hidden />
          {t("add")}
        </Button>
        <span className="text-xs text-muted-foreground">
          {t("hint", { size: formatBytes(DOCUMENT_MAX_BYTES, locale) })}
        </span>
      </div>

      {error && (
        <p role="alert" className="text-xs break-words text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
