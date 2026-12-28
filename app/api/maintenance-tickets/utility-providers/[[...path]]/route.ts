import { areaHandlers } from "@/app/api/maintenance-tickets/_lib/area-route";

/** Utility provider names (internet, water, gas, power, waste). MAINTENANCE §8. */
const area = areaHandlers("utility-providers");

export const GET = area.GET;
export const POST = area.POST;
export const PATCH = area.PATCH;
export const DELETE = area.DELETE;
