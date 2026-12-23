"use client";

import { useState } from "react";
import { goerReviewsService, type GoerFileResult } from "@/lib/api/services/goer-reviews.service";
import { ManualImportError } from "@/lib/api/services/manual-import.service";

/** PHP accepts at most 20 files in one request. */
const BATCH_SIZE = 20;
/** Data allows 20 uploads a minute, so a full minute always frees the limit. */
const RATE_LIMIT_WAIT_MS = 60_000;

async function uploadBatch(files: File[]) {
  try {
    return await goerReviewsService.upload(files);
  } catch (error) {
    if (!(error instanceof ManualImportError) || error.code !== "RATE_LIMITED") throw error;
    await new Promise((resolve) => setTimeout(resolve, RATE_LIMIT_WAIT_MS));
    return goerReviewsService.upload(files);
  }
}

/** Uploads any number of GOER reports, batch by batch. Files that fail stay chosen, to try again. */
export function useGoerReviewUpload() {
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<GoerFileResult[]>([]);
  const [unknownStores, setUnknownStores] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const choose = (chosen: File[]) => {
    setFiles(chosen);
    setResults([]);
    setUnknownStores([]);
  };

  const upload = async () => {
    const queue = files;
    const done: GoerFileResult[] = [];
    const unknown = new Set<string>();
    let blocked: string | null = null;

    setIsUploading(true);
    setTotal(queue.length);
    setResults([]);
    setUnknownStores([]);

    for (let start = 0; start < queue.length; start += BATCH_SIZE) {
      const batch = queue.slice(start, start + BATCH_SIZE);
      const failBatch = (error: string) => batch.map((file) => ({ file: file.name, status: "failed" as const, error }));

      if (blocked) {
        done.push(...failBatch(blocked));
      } else {
        try {
          const response = await uploadBatch(batch);
          done.push(...response.results);
          response.unknown_stores.forEach((store) => unknown.add(store));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          done.push(...failBatch(message));
          // Without a session or the permission every later batch would fail the same way.
          if (error instanceof ManualImportError && ["NOT_AUTHENTICATED", "FORBIDDEN"].includes(error.code)) {
            blocked = message;
          }
        }
      }

      setResults([...done]);
      setUnknownStores([...unknown].sort());
    }

    setFiles(queue.filter((_, index) => done[index]?.status === "failed"));
    setIsUploading(false);
  };

  return { files, results, unknownStores, total, isUploading, choose, upload };
}
