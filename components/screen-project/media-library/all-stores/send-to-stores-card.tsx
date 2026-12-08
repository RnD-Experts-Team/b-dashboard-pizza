"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StoreMultiSelect, type StoreOption } from "@/components/business-reports/store-multi-select";
import { MediaUploadDropzone } from "@/components/screen-project/media-library/media-upload-dropzone";
import { cn } from "@/lib/utils";
import type { StoreSelection } from "@/types/business-reports.types";
import type { MediaUploadJob } from "@/types/screen-project-media.types";
import type { SendToStoresOptions, StoresUploadJob } from "@/types/screen-media-library.types";

interface SendToStoresCardProps {
  storeOptions: StoreOption[];
  jobs: StoresUploadJob[];
  onSend: (files: File[], options: SendToStoresOptions) => void;
}

/** The dropzone speaks the per-station library's job shape: map ours onto it. */
function asDropzoneJob(job: StoresUploadJob): MediaUploadJob {
  return {
    uploadId: job.key,
    fileName: job.fileName,
    totalChunks: job.totalChunks,
    uploadedChunks: job.uploadedChunks,
    status: job.status === "sent" ? "done" : job.status,
    error: job.error,
  };
}

/**
 * Pick the stores, then drop files: each file is uploaded once and the server copies it to
 * every chosen store (every station there; the Drive Thru only when switched on), optionally
 * as the primary media.
 */
export function SendToStoresCard({ storeOptions, jobs, onSend }: SendToStoresCardProps) {
  const t = useTranslations("screenMediaLibrary");
  const [targets, setTargets] = useState<StoreSelection>([]);
  const [isPrimary, setIsPrimary] = useState(false);
  const [includeDriveThru, setIncludeDriveThru] = useState(false);

  const stores = targets === "all" ? storeOptions.map((o) => o.id) : targets;
  const ready = stores.length > 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 font-heading text-base font-semibold">
          <Send className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {t("sendTitle")}
        </CardTitle>
        <CardDescription>{t("sendHint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{t("targetStores")}</span>
            <StoreMultiSelect options={storeOptions} value={targets} onChange={setTargets} className="w-56" />
          </div>
          <div className="flex items-center gap-2">
            <Switch id="sm-primary" checked={isPrimary} onCheckedChange={setIsPrimary} />
            <Label htmlFor="sm-primary" className="text-sm font-normal">{t("makePrimary")}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="sm-drive-thru" checked={includeDriveThru} onCheckedChange={setIncludeDriveThru} />
            <Label htmlFor="sm-drive-thru" className="text-sm font-normal">{t("includeDriveThru")}</Label>
          </div>
        </div>

        <p className="text-xs text-muted-foreground" aria-live="polite">
          {ready ? t("sendingTo", { count: stores.length }) : t("pickTargetsFirst")}
        </p>

        {/* Until a store is picked, the dropzone is shown but cannot be used. */}
        <div
          aria-disabled={!ready}
          inert={!ready}
          className={cn(!ready && "pointer-events-none opacity-50")}
        >
          <MediaUploadDropzone
            uploadJobs={jobs.map(asDropzoneJob)}
            onUploadFiles={(files) => onSend(files, { stores, isPrimary, includeDriveThru })}
          />
        </div>
      </CardContent>
    </Card>
  );
}
