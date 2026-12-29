import { areaHandlers } from "@/app/api/maintenance-tickets/_lib/area-route";

/** Equipment groups: rename and delete. MAINTENANCE §8. */
const area = areaHandlers("equipment-groups");

export const GET = area.GET;
export const POST = area.POST;
export const PATCH = area.PATCH;
export const DELETE = area.DELETE;
