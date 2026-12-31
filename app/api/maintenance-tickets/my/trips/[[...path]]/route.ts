import { areaHandlers } from "@/app/api/maintenance-tickets/_lib/area-route";

/** The signed-in technician's own trips and everything he does on one. MAINTENANCE §3. */
const area = areaHandlers("my/trips");

export const GET = area.GET;
export const POST = area.POST;
export const PATCH = area.PATCH;
export const PUT = area.PUT;
export const DELETE = area.DELETE;
