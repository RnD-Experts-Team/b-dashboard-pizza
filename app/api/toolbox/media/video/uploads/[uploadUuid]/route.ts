import { NextRequest } from "next/server";
import { toolboxDelete } from "@/app/api/toolbox/_lib/toolbox-proxy";
import { checkUpload } from "@/app/api/toolbox/_lib/courses-proxy";

type Params = { params: Promise<{ uploadUuid: string }> };

/** DELETE /media/video/uploads/{uuid}: cancel. Always answers 200 `{ status: "cancelled" }`. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const { uploadUuid } = await params;
  const bad = checkUpload(uploadUuid);
  if (bad) return bad;
  return toolboxDelete(request, `/media/video/uploads/${uploadUuid}`);
}
