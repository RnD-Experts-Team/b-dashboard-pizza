import { request } from "@/lib/courses/http";
import type { RawDirectoryUser } from "@/lib/courses/directory";

/**
 * The account directory, for the assign dialog's store and specialist lists.
 * Bare axios through our own `/api/users` proxy (never `axiosClient`, see
 * `lib/courses/http.ts`). It needs the user-management permission: a caller
 * without it gets `FORBIDDEN`, and the dialog falls back to searching by name.
 */

const PER_PAGE = 500;
/** Safety stop: 6 pages of 500 is far more people than the company has. */
const MAX_PAGES = 6;

interface UsersPage {
  data?: { data?: RawDirectoryUser[]; last_page?: number };
}

export const courseDirectoryService = {
  /** Every account, page by page (one page today). */
  async listAll(signal?: AbortSignal): Promise<RawDirectoryUser[]> {
    const all: RawDirectoryUser[] = [];
    let page = 1;
    let last = 1;
    do {
      const body = await request<UsersPage>({
        method: "GET",
        url: "/api/users",
        params: { per_page: PER_PAGE, page },
        signal,
        timeout: 60_000,
      });
      all.push(...(body.data?.data ?? []));
      last = body.data?.last_page ?? 1;
      page += 1;
    } while (page <= last && page <= MAX_PAGES);
    return all;
  },
};
