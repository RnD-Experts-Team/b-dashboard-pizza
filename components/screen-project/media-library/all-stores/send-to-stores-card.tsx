"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StoreMultiSelect, type StoreOption } from "@/components/business-reports/store-multi-select";
import { MediaUploadDropzone } from "@/components/screen-project/media-library/media-upload-dropzone";
import { screenMediaLibraryService } from "@/lib/api/services/screen-media-library.service";
import { cn } from "@/lib/utils";
import type { StoreSelection } from "@/types/business-reports.types";
import type { MediaUploadJob } from "@/types/screen-project-media.types";
import type { LibraryStore, SendToStoresOptions, StoresUploadJob } from "@/types/screen-media-library.types";
import { ScreenPicker } from "./screen-picker";

interface SendToStoresCardProps {
  storeOptions: StoreOption[];
  storeLabel: (storeNumber: string) => string;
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

/** The chosen stores' screens, read again when the store choice changes. */
function useStoreScreens(stores: string[]) {
  const [data, setData] = useState<LibraryStore[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const key = stores.join("|");

  useEffect(() => {
    const list = key ? key.split("|") : [];
    if (list.length === 0) {
      setData(null);
      setFailed(false);
      return;
    }
    let live = true;
    const load = async () => {
      setIsLoading(true);
      try {
        const res = await screenMediaLibraryService.list(list);
        if (!live) return;
        setData(res.stores);
        setFailed(false);
      } catch {
        if (live) setFailed(true);
      } finally {
        if (live) setIsLoading(false);
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [key]);

  return { data, isLoading, failed };
}

/**
 * Pick the stores, then the screens there, then drop files: each file is uploaded once and
 * the server copies it to every chosen store, onto the chosen screens only, optionally as
 * the primary media.
 */
export function SendToStoresCard({ storeOptions, storeLabel, jobs, onSend }: SendToStoresCardProps) {
  const t = useTranslations("screenMediaLibrary");
  const [targets, setTargets] = useState<StoreSelection>([]);
  const [isPrimary, setIsPrimary] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const stores = targets === "all" ? storeOptions.map((o) => o.id) : targets;
  const screens = useStoreScreens(stores);

  // A store's screens start chosen when they first appear (all but the Drive Thru);
  // choices already made stay as they are.
  const seen = useRef<Set<number>>(new Set());
  useEffect(() => {
    const fresh = (screens.data ?? []).flatMap((s) => s.stations).filter((st) => !seen.current.has(st.id));
    if (fresh.length === 0) return;
    fresh.forEach((st) => seen.current.add(st.id));
    setSelected((prev) => new Set([...prev, ...fresh.filter((st) => st.type !== "drive_through").map((st) => st.id)]));
  }, [screens.data]);

  // Only screens of the stores still chosen count, and only stores with a chosen screen are sent.
  const shown = screens.data ?? [];
  const chosenStations = shown.flatMap((s) => s.stations.filter((st) => selected.has(st.id)).map((st) => st.id));
  const chosenStores = shown.filter((s) => s.stations.some((st) => selected.has(st.id))).map((s) => s.store_number);
  const ready = chosenStations.length > 0 && !screens.isLoading;

  const hint = () => {
    if (stores.length === 0) return t("pickTargetsFirst");
    if (chosenStations.length === 0) return t("pickScreensFirst");
    return t("sendingToScreens", { screens: chosenStations.length, stores: chosenStores.length });
  };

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
        </div>

        {stores.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-sm font-medium">{t("screensTitle")}</span>
            <ScreenPicker
              stores={screens.data}
              isLoading={screens.isLoading}
              failed={screens.failed}
              storeLabel={storeLabel}
              selected={selected}
              onChange={setSelected}
            />
          </div>
        )}

        <p className="text-xs text-muted-foreground" aria-live="polite">{hint()}</p>

        {/* Until a screen is chosen, the dropzone is shown but cannot be used. */}
        <div aria-disabled={!ready} inert={!ready} className={cn(!ready && "pointer-events-none opacity-50")}>
          <MediaUploadDropzone
            uploadJobs={jobs.map(asDropzoneJob)}
            onUploadFiles={(files) => onSend(files, { stores: chosenStores, stations: chosenStations, isPrimary })}
          />
        </div>
      </CardContent>
    </Card>
  );
}
