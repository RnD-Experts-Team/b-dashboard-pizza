import { areaHandlers } from "@/app/api/maintenance-tickets/_lib/area-route";

/** Equipment types, their groups and linked issues. MAINTENANCE §8. */
const area = areaHandlers("equipment-types");

export const GET = area.GET;
export const POST = area.POST;
export const PATCH = area.PATCH;
export const DELETE = area.DELETE;
