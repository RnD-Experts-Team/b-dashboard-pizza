import axios from "axios";
import type { PaystubLanguage, StorePaystubs } from "@/types/paystubs.types";

const FILE_TIMEOUT_MS = 5 * 60_000;

/* Duplicated per-service by convention — see employee.service.ts. */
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

/** `store` is the store number (e.g. "03795-00021"), never the numeric id. */
const base = (store: string) => `/api/v1/stores/${encodeURIComponent(store)}/paystubs`;

export const paystubsService = {
  async list(store: string, week: string | null, signal?: AbortSignal): Promise<StorePaystubs> {
    const { data } = await axios.get<StorePaystubs>(base(store), {
      params: week ? { week } : undefined,
      headers: buildHeaders(),
      timeout: 30_000,
      signal,
    });
    return data;
  },

  async pdf(
    store: string,
    employeeId: number,
    week: string,
    lang: PaystubLanguage,
    signal?: AbortSignal,
  ): Promise<Blob> {
    const { data } = await axios.get<Blob>(`${base(store)}/${employeeId}/pdf`, {
      params: { week, lang },
      headers: buildHeaders(),
      responseType: "blob",
      timeout: FILE_TIMEOUT_MS,
      signal,
    });
    return data;
  },

  async zip(store: string, week: string, lang: PaystubLanguage): Promise<Blob> {
    const { data } = await axios.get<Blob>(`${base(store)}/zip`, {
      params: { week, lang },
      headers: buildHeaders(),
      responseType: "blob",
      timeout: FILE_TIMEOUT_MS,
    });
    return data;
  },
};
