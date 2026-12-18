import { NextRequest } from "next/server";
import {
  checkSegments,
  toolboxDelete,
  toolboxPost,
} from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ typeId: string }> };

/** POST /course-types/{id}: rename a type. Updates are POST, never PUT. */
export async function POST(request: NextRequest, { params }: Params) {
  const { typeId } = await params;
  const bad = checkSegments({ ids: [typeId] });
  if (bad) return bad;
  return toolboxPost(request, `/course-types/${typeId}`);
}

/** DELETE /course-types/{id} → 204. Soft: its courses keep showing the name. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const { typeId } = await params;
  const bad = checkSegments({ ids: [typeId] });
  if (bad) return bad;
  return toolboxDelete(request, `/course-types/${typeId}`);
}
