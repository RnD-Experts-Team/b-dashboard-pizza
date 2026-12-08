import { NextRequest } from "next/server";
import { proxyScheduling } from "../_lib/proxy";

export async function GET(request: NextRequest) {
  return proxyScheduling(request, "/absence-reasons", { method: "GET" });
}
