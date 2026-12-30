/* ────────────────────────────────────────────────────────────────────────── */
/*  Maintenance — store profile service (MAINTENANCE §8)                      */
/*                                                                            */
/*  Utilities, their companies, equipment types and each store's equipment.   */
/*  Paths use the store NUMBER. Internal routes: app/api/maintenance-tickets/ */
/*  {utilities,utility-providers,equipment-groups,equipment-types},           */
/*  stores/[store]/{profile,providers,equipment}.                             */
/* ────────────────────────────────────────────────────────────────────────── */

import { http, seg } from "@/lib/api/maintenance-system/http";
import type {
  EquipmentType,
  EquipmentTypeInput,
  EquipmentTypeList,
  EquipmentUnit,
  EquipmentUnitInput,
  Page,
  PhotoType,
  StoreDetailsInput,
  StoreProfile,
  UnitCosts,
  UnitIssue,
  UnitPhoto,
  Utility,
  UtilityProvider,
  UtilityWithProviders,
} from "@/types/maintenance-system";

const unitPath = (store: string, unitId: number) => `/stores/${seg(store)}/equipment/${seg(unitId)}`;

export const maintenanceStoreProfileService = {
  /* ── Catalog ────────────────────────────────────────────────────────── */

  listUtilities(signal?: AbortSignal): Promise<UtilityWithProviders[]> {
    return http.rows<UtilityWithProviders>("/utilities", { signal });
  },
  createUtility(name: string): Promise<unknown> {
    return http.post("/utilities", { name });
  },
  renameUtility(utility: Utility, name: string): Promise<unknown> {
    return http.patch(`/utilities/${seg(utility)}`, { name });
  },
  deleteUtility(utility: Utility): Promise<null> {
    return http.delete(`/utilities/${seg(utility)}`);
  },
  listProviders(utility: Utility, signal?: AbortSignal): Promise<UtilityProvider[]> {
    return http.rows<UtilityProvider>("/utility-providers", { query: { utility }, signal });
  },
  createProvider(utility: Utility, name: string): Promise<UtilityProvider> {
    return http.post<UtilityProvider>("/utility-providers", { utility, name });
  },
  renameProvider(id: number, name: string): Promise<unknown> {
    return http.patch(`/utility-providers/${seg(id)}`, { name });
  },
  deleteProvider(id: number): Promise<null> {
    return http.delete(`/utility-providers/${seg(id)}`);
  },
  renameGroup(id: number, name: string): Promise<unknown> {
    return http.patch(`/equipment-groups/${seg(id)}`, { name });
  },
  deleteGroup(id: number): Promise<null> {
    return http.delete(`/equipment-groups/${seg(id)}`);
  },
  /** Keeps the `{data, groups}` envelope. */
  listTypes(signal?: AbortSignal): Promise<EquipmentTypeList> {
    return http.raw<EquipmentTypeList>("GET", "/equipment-types", { signal });
  },
  createType(input: EquipmentTypeInput): Promise<EquipmentType> {
    return http.post<EquipmentType>("/equipment-types", input);
  },
  updateType(id: number, input: EquipmentTypeInput): Promise<EquipmentType> {
    return http.patch<EquipmentType>(`/equipment-types/${seg(id)}`, input);
  },
  deleteType(id: number): Promise<null> {
    return http.delete(`/equipment-types/${seg(id)}`);
  },

  /* ── One store ──────────────────────────────────────────────────────── */

  getProfile(store: string, signal?: AbortSignal): Promise<StoreProfile> {
    return http.get<StoreProfile>(`/stores/${seg(store)}/profile`, { signal });
  },
  updateStore(store: string, input: StoreDetailsInput): Promise<unknown> {
    return http.post(`/stores/${seg(store)}/profile`, input);
  },
  setProvider(store: string, utility: Utility, utilityProviderId: number | null): Promise<unknown> {
    return http.put(`/stores/${seg(store)}/providers/${seg(utility)}`, { utilityProviderId });
  },
  getUnit(store: string, unitId: number, signal?: AbortSignal): Promise<EquipmentUnit> {
    return http.get<EquipmentUnit>(unitPath(store, unitId), { signal });
  },
  createUnit(store: string, input: EquipmentUnitInput): Promise<EquipmentUnit> {
    return http.post<EquipmentUnit>(`/stores/${seg(store)}/equipment`, input);
  },
  updateUnit(store: string, unitId: number, input: Partial<EquipmentUnitInput>): Promise<EquipmentUnit> {
    return http.patch<EquipmentUnit>(unitPath(store, unitId), input);
  },
  moveUnit(store: string, unitId: number, storeNumber: string, date: string): Promise<unknown> {
    return http.post(`${unitPath(store, unitId)}/move`, { store: storeNumber, date });
  },
  replaceUnit(store: string, unitId: number, date: string): Promise<unknown> {
    return http.post(`${unitPath(store, unitId)}/replace`, { date });
  },
  deleteUnit(store: string, unitId: number): Promise<null> {
    return http.delete(unitPath(store, unitId));
  },
  addPhotos(store: string, unitId: number, photoType: PhotoType, files: File[]): Promise<UnitPhoto[]> {
    return http.post<UnitPhoto[]>(`${unitPath(store, unitId)}/photos`, { photoType, files });
  },
  deletePhoto(store: string, unitId: number, photoId: number): Promise<null> {
    return http.delete(`${unitPath(store, unitId)}/photos/${seg(photoId)}`);
  },
  listUnitIssues(
    store: string,
    unitId: number,
    query: { openOnly?: boolean; page: number; perPage: number },
    signal?: AbortSignal,
  ): Promise<Page<UnitIssue>> {
    return http.page<UnitIssue>(`${unitPath(store, unitId)}/issues`, { query, signal });
  },
  /** Money: its own path, for whoever may see costs. */
  getUnitCosts(store: string, unitId: number, signal?: AbortSignal): Promise<UnitCosts> {
    return http.get<UnitCosts>(`${unitPath(store, unitId)}/costs`, { signal });
  },
};
