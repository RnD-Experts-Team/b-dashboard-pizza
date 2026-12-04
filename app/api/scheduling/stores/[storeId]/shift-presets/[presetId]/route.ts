import { NextRequest } from "next/server";
import { proxyScheduling } from "../../../../_lib/proxy";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; presetId: string }> },
) {
  const { storeId, presetId } = await params;
  return proxyScheduling(request, `/stores/${encodeURIComponent(storeId)}/shift-presets/${encodeURIComponent(presetId)}`, { method: "DELETE" });
}
