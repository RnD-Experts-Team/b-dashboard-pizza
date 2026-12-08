"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { screenMediaLibraryService } from "@/lib/api/services/screen-media-library.service";
import {
  CHUNK_SIZE,
  PARALLEL_CHUNKS,
  describeUpload,
  withRetry,
} from "@/lib/hooks/use-screen-project-media";
import type {
  LibraryMedia,
  MediaLibraryResponse,
  SendToStoresOptions,
  StoresUploadJob,
} from "@/types/screen-media-library.types";

/** While the server is still copying an upload to its stores, the page re-reads this often. */
const COPY_POLL_MS = 3_000;
const CLEAR_SENT_JOBS_AFTER_MS = 4_000;
const HTTP_FORBIDDEN = 403;

export type LibraryLoadError = "forbidden" | "failed" | null;

/** The server's message for a refused action, else a plain fallback. */
export function libraryErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: unknown; error?: { message?: unknown } } | undefined;
    const message = data?.message ?? data?.error?.message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}

/**
 * The Screen Project media library across stores (`screens media`): every station's media at
 * `stores`, the recent uploads sent to them, and the actions — send one file to many stores
 * (uploaded once; the server copies it to each store), make primary, delete.
 *
 * Polls while an upload is still being copied to its stores, so its progress and the new
 * media show up without a reload.
 */
export function useScreenMediaLibrary(stores: string[]) {
  const [data, setData] = useState<MediaLibraryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<LibraryLoadError>(null);
  const [jobs, setJobs] = useState<StoresUploadJob[]>([]);
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set());

  const storesKey = stores.join("|");
  const storesRef = useRef(stores);
  storesRef.current = stores;
  // Answers for an older store list must not overwrite a newer one.
  const requestSeq = useRef(0);

  const refetch = useCallback(async (quiet = false) => {
    const current = storesRef.current;
    const seq = ++requestSeq.current;
    if (current.length === 0) {
      setData(null);
      setError(null);
      return;
    }
    if (!quiet) setIsLoading(true);
    try {
      const next = await screenMediaLibraryService.list(current);
      if (seq !== requestSeq.current) return;
      setData(next);
      setError(null);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      const forbidden = axios.isAxiosError(err) && err.response?.status === HTTP_FORBIDDEN;
      setError(forbidden ? "forbidden" : "failed");
    } finally {
      if (seq === requestSeq.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refetch();
  }, [storesKey, refetch]);

  const copying = (data?.broadcasts ?? []).some((b) => b.status === "pending" || b.status === "copying");
  useEffect(() => {
    if (!copying) return;
    const timer = setInterval(() => void refetch(true), COPY_POLL_MS);
    return () => clearInterval(timer);
  }, [copying, refetch]);

  /** Where each media lives, to name exactly those stores in an action. */
  const storeOfMedia = useMemo(
    () =>
      new Map(
        (data?.stores ?? []).flatMap((store) =>
          store.stations.flatMap((station) => station.media.map((media) => [media.id, store.store_number] as const)),
        ),
      ),
    [data],
  );

  const storesFor = useCallback(
    (ids: number[]) => [...new Set(ids.map((id) => storeOfMedia.get(id)).filter((s): s is string => !!s))],
    [storeOfMedia],
  );

  const withBusy = useCallback(async (ids: number[], action: () => Promise<void>) => {
    setBusyIds((prev) => new Set([...prev, ...ids]));
    try {
      await action();
    } finally {
      setBusyIds((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
      await refetch(true);
    }
  }, [refetch]);

  /** Each id becomes the primary of its own station. Throws the server's refusal. */
  const setPrimary = useCallback(
    (ids: number[]) => withBusy(ids, () => screenMediaLibraryService.setPrimary(storesFor(ids), ids)),
    [withBusy, storesFor],
  );

  const remove = useCallback(
    (ids: number[]) => withBusy(ids, () => screenMediaLibraryService.remove(storesFor(ids), ids)),
    [withBusy, storesFor],
  );

  /**
   * Sends each file ONCE (chunked, retried like the per-station library); the server copies it
   * to every chosen store. Chunks name the first chosen store, where pizzasys checks the permission.
   */
  const sendToStores = useCallback(
    async (files: File[], options: SendToStoresOptions) => {
      if (files.length === 0 || options.stores.length === 0) return;
      const chunkStore = options.stores[0];

      const update = (key: string, patch: (j: StoresUploadJob) => Partial<StoresUploadJob>) =>
        setJobs((prev) => prev.map((j) => (j.key === key ? { ...j, ...patch(j) } : j)));

      const sendOne = async (file: File) => {
        const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
        const key = `${file.name}-${file.size}-${Date.now()}-${Math.random()}`;
        setJobs((prev) => [
          ...prev,
          { key, fileName: file.name, totalChunks, uploadedChunks: 0, storeCount: options.stores.length, status: "uploading" },
        ]);

        try {
          const { upload_id } = await withRetry(() =>
            screenMediaLibraryService.initUpload(options.stores, totalChunks),
          );

          // A small pool of workers, each taking the next chunk until none are left.
          const queue = Array.from({ length: totalChunks }, (_, i) => i);
          const worker = async (): Promise<void> => {
            const index = queue.shift();
            if (index === undefined) return;
            const start = index * CHUNK_SIZE;
            const chunk = file.slice(start, start + CHUNK_SIZE);
            await withRetry(() => screenMediaLibraryService.uploadChunk(upload_id, index, chunkStore, chunk));
            update(key, (j) => ({ uploadedChunks: j.uploadedChunks + 1 }));
            return worker();
          };
          await Promise.all(Array.from({ length: Math.min(PARALLEL_CHUNKS, totalChunks) }, worker));

          update(key, () => ({ status: "finalizing" }));
          const { upload_id: _id, ...item } = await describeUpload(file, upload_id, totalChunks);
          // Single attempt: the server removes the chunks once it has joined them.
          await screenMediaLibraryService.complete(upload_id, item, {
            stores: options.stores,
            is_primary: options.isPrimary,
            include_drive_thru: options.includeDriveThru,
          });
          update(key, () => ({ status: "sent" }));
        } catch (err) {
          update(key, () => ({ status: "error", error: libraryErrorMessage(err, "Upload failed") }));
        }

        await refetch(true);
      };

      // One file at a time, so the first one reaches the stores first.
      await files.reduce<Promise<void>>((previous, file) => previous.then(() => sendOne(file)), Promise.resolve());

      setTimeout(() => setJobs((prev) => prev.filter((j) => j.status !== "sent")), CLEAR_SENT_JOBS_AFTER_MS);
    },
    [refetch],
  );

  /** Every loaded copy of one upload, across the stores shown. */
  const mediaOfBroadcast = useCallback(
    (broadcastId: number): LibraryMedia[] =>
      (data?.stores ?? []).flatMap((s) => s.stations.flatMap((st) => st.media.filter((m) => m.broadcast_id === broadcastId))),
    [data],
  );

  return {
    data,
    isLoading,
    error,
    jobs,
    busyIds,
    refetch,
    sendToStores,
    setPrimary,
    remove,
    mediaOfBroadcast,
  };
}
