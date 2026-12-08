import axios from "axios";
import type { FinalizeUploadItem } from "@/types/screen-project-media.types";
import type { MediaLibraryResponse } from "@/types/screen-media-library.types";

/**
 * The Screen Project media library across stores (ScreensPizza `/media-library`, permission
 * `screens media` checked by pizzasys at EVERY store sent). Stores are store NUMBERS.
 * Same token handling as `screen-project-media.service.ts`.
 */

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("auth-token");
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.state?.token ?? null;
  } catch {
    return null;
  }
}

function buildHeaders() {
  const token = getToken();
  if (!token) throw new Error("Not logged in.");
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

const BASE = "/api/screen-project/media-library";
const REQUEST_TIMEOUT_MS = 30_000;
/** Assembling the chunks into one file takes longer than a plain request. */
const FINALIZE_TIMEOUT_MS = 120_000;
/** A chunk that makes no progress for this long is aborted (and retried by the caller). */
const CHUNK_STALL_MS = 45_000;

export const screenMediaLibraryService = {
  async list(stores: string[]): Promise<MediaLibraryResponse> {
    const query = new URLSearchParams(stores.map((store) => ["stores", store]));
    const { data } = await axios.get<MediaLibraryResponse>(`${BASE}?${query}`, {
      headers: buildHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
    });
    return {
      stores: Array.isArray(data?.stores) ? data.stores : [],
      broadcasts: Array.isArray(data?.broadcasts) ? data.broadcasts : [],
    };
  },

  async initUpload(stores: string[], total_chunks: number): Promise<{ upload_id: string }> {
    const { data } = await axios.post<{ upload_id: string }>(
      `${BASE}/uploads`,
      { stores, total_chunks },
      { headers: buildHeaders(), timeout: REQUEST_TIMEOUT_MS },
    );
    return data;
  },

  /** One chunk; `store` is one of the upload's stores (where pizzasys checks the permission). */
  async uploadChunk(uploadId: string, chunkIndex: number, store: string, chunk: Blob): Promise<void> {
    const form = new FormData();
    form.append("chunk", chunk);

    const controller = new AbortController();
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    const armStallTimer = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => controller.abort(), CHUNK_STALL_MS);
    };

    armStallTimer();
    try {
      await axios.post(
        `${BASE}/uploads/${uploadId}/chunks/${chunkIndex}?${new URLSearchParams({ store })}`,
        form,
        { headers: buildHeaders(), signal: controller.signal, onUploadProgress: armStallTimer },
      );
    } finally {
      clearTimeout(stallTimer);
    }
  },

  /** Joins the file once; the server then copies it to each store (answers 202 before that). */
  async complete(
    uploadId: string,
    item: Omit<FinalizeUploadItem, "upload_id" | "is_primary">,
    options: { stores: string[]; is_primary: boolean; include_drive_thru: boolean },
  ): Promise<{ broadcast: { id: number } }> {
    const { data } = await axios.post<{ broadcast: { id: number } }>(
      `${BASE}/uploads/${uploadId}/complete`,
      { ...item, ...options },
      { headers: buildHeaders(), timeout: FINALIZE_TIMEOUT_MS },
    );
    return data;
  },

  /** Makes each media the primary of its own station. */
  async setPrimary(stores: string[], ids: number[]): Promise<void> {
    await axios.post(`${BASE}/media/primary`, { stores, ids }, { headers: buildHeaders(), timeout: REQUEST_TIMEOUT_MS });
  },

  async remove(stores: string[], ids: number[]): Promise<void> {
    await axios.delete(`${BASE}/media`, {
      headers: buildHeaders(),
      data: { stores, ids },
      timeout: REQUEST_TIMEOUT_MS,
    });
  },
};
