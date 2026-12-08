import type { StationMedia } from "@/types/screen-project-media.types";

/** A station's media in the all-stores library; `broadcast_id` links copies of one upload. */
export interface LibraryMedia extends StationMedia {
  broadcast_id?: number | null;
}

export interface LibraryStation {
  id: number;
  name: string;
  type: "standard" | "drive_through" | string;
  media: LibraryMedia[];
}

export interface LibraryStore {
  /** Store NUMBER, e.g. "03795-00001". */
  store_number: string;
  stations: LibraryStation[];
}

export type BroadcastStatus = "pending" | "copying" | "done" | "failed";

/** One upload sent to many stores, cut down to the stores the request named. */
export interface MediaBroadcast {
  id: number;
  type: "image" | "video";
  file_name: string | null;
  size_bytes: number | null;
  is_primary: boolean;
  include_drive_thru: boolean;
  status: BroadcastStatus;
  user_name: string | null;
  stores: string[];
  stores_done: string[];
  failures: Array<{ store: string | null; error: string }>;
  created_at: string | null;
  finished_at: string | null;
}

export interface MediaLibraryResponse {
  stores: LibraryStore[];
  broadcasts: MediaBroadcast[];
}

export interface SendToStoresOptions {
  /** Only stores that have at least one chosen screen. */
  stores: string[];
  /** The chosen screens (station ids), each at one of `stores`. */
  stations: number[];
  isPrimary: boolean;
}

/** One file being sent to many stores, as the page shows it. */
export interface StoresUploadJob {
  key: string;
  fileName: string;
  totalChunks: number;
  uploadedChunks: number;
  storeCount: number;
  status: "uploading" | "finalizing" | "sent" | "error";
  error?: string;
}
