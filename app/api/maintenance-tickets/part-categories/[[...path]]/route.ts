import { areaHandlers } from "@/app/api/maintenance-tickets/_lib/area-route";

/** What parts are used for: list, add, rename, delete. MAINTENANCE §1. */
const area = areaHandlers("part-categories");

export const GET = area.GET;
export const POST = area.POST;
export const PATCH = area.PATCH;
export const PUT = area.PUT;
export const DELETE = area.DELETE;
