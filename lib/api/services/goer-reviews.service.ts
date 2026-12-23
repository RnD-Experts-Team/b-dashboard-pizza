import axios from "axios";
import { ManualImportError, getToken, handleAxiosError } from "./manual-import.service";

export type GoerFileResult =
  | { file: string; status: "failed"; error: string }
  | {
      file: string;
      status: "imported" | "updated";
      store_number: string;
      review_date: string;
      form_name: string;
      score: number;
      rating: string;
    };

export interface GoerUploadResponse {
  /** One per uploaded file, in the order they were sent. */
  results: GoerFileResult[];
  /** Store numbers in the reports that the system has no store for. */
  unknown_stores: string[];
}

const UPLOAD_TIMEOUT_MS = 130_000;

export const goerReviewsService = {
  async upload(files: File[]): Promise<GoerUploadResponse> {
    const token = getToken();
    if (!token) {
      throw new ManualImportError("You must be logged in to upload reports.", "NOT_AUTHENTICATED");
    }

    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));

    try {
      const response = await axios.post<GoerUploadResponse>("/api/data/goer-reviews/upload", formData, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        timeout: UPLOAD_TIMEOUT_MS,
      });
      return response.data;
    } catch (err) {
      return handleAxiosError(err);
    }
  },
};
