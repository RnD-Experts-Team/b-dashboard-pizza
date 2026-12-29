import { NextRequest } from "next/server";
import { invalidParam, isPositiveIntParam, proxyNotifications } from "../../../_lib/proxy";
import { validateAnswerBody } from "../../../_lib/validate";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PUT /api/announcements/:id/question/answer  { answer: "..." }
 * Proxy → PUT {NOTIFICATIONS_BASE_URL}/announcements/:id/question/answer
 * Saves (or replaces) the caller's answer. Answers the updated question
 * (`{ id, text, my_answer, answered_at }`). 422 `errors.answer` when it is not
 * 10–2000 characters, 404 when the post is gone / no longer live.
 */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isPositiveIntParam(id)) return invalidParam("announcement id");
  return proxyNotifications(request, `/announcements/${id}/question/answer`, {
    method: "PUT",
    body: "json",
    validateJson: validateAnswerBody,
  });
}
