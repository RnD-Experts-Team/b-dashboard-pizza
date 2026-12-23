/**
 * Who may open what (docs/KPI.md §2). The pizzasys auth rules decide, asked with
 * the same method and path the server is asked:
 *
 *   anyone who sees the store's reports   that store's KPI
 *   Store Manager                         the same, plus disputing their own store
 *   KPI Specialist (`manage kpi`, global) everything on KPI management
 *
 * The server stays the authority: a 403 still shows its own state.
 */
import type { CanAccessParams } from "@/lib/auth/can-access";

export const MANAGE_KPI_PERMISSION = "manage kpi";

const DATA = "Data";
/** Any valid period works for a rule probe: rules match the path's shape, not its dates. */
const SAMPLE_PERIOD = "2026/1";

/** `id` is the NUMERIC store id (it keys the permissions); `storeId` the number in the path. */
export interface StoreRef {
  id: string;
  storeId: string;
}

export const KPI_ROUTES = {
  storeKpi: (store: StoreRef): CanAccessParams => ({
    service: DATA,
    method: "GET",
    path: `/stores/${store.storeId}/kpi/${SAMPLE_PERIOD}`,
    storeId: store.id,
  }),
  dispute: (store: StoreRef): CanAccessParams => ({
    service: DATA,
    method: "POST",
    path: `/stores/${store.storeId}/score-disputes`,
    storeId: store.id,
  }),
  /** No store in the path: the permission must be held globally. */
  management: (): CanAccessParams => ({ service: DATA, method: "GET", path: `/kpi/${SAMPLE_PERIOD}` }),
} as const;

/**
 * The menu entries (sidebar and bottom nav), any of which shows the item. Seeing a
 * store's reports is what gives its KPI, so the reports rule counts as well.
 */
export const KPI_NAV = {
  store: (storeId: string | undefined): CanAccessParams[] => [
    { service: DATA, method: "GET", path: `/stores/*/kpi/${SAMPLE_PERIOD}`, storeId },
    { service: DATA, method: "GET", path: "/reports/dspr/", storeId },
  ],
  management: (): CanAccessParams[] => [KPI_ROUTES.management()],
};
