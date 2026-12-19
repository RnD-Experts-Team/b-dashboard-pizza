import { NextRequest } from "next/server";
import {
  checkSegments,
  toolboxDelete,
  toolboxPost,
} from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ enrollmentId: string }> };

/** POST /course-enrollments/{id}: move the due date and/or grant one extra quiz attempt. */
export async function POST(request: NextRequest, { params }: Params) {
  const { enrollmentId } = await params;
  const bad = checkSegments({ ids: [enrollmentId] });
  if (bad) return bad;
  return toolboxPost(request, `/course-enrollments/${enrollmentId}`);
}

/** DELETE /course-enrollments/{id}: unassign → `result: "deleted" | "cancelled"`. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const { enrollmentId } = await params;
  const bad = checkSegments({ ids: [enrollmentId] });
  if (bad) return bad;
  return toolboxDelete(request, `/course-enrollments/${enrollmentId}`);
}
