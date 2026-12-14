import { NextRequest } from "next/server";
import { checkSegments, toolboxPost } from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ lessonId: string }> };

/** POST /lessons/{id}/quiz-attempts: submit answers (`{ answers: { questionId: [optionIds] } }`). Never an attempt number. */
export async function POST(request: NextRequest, { params }: Params) {
  const { lessonId } = await params;
  const bad = checkSegments({ ids: [lessonId] });
  if (bad) return bad;
  return toolboxPost(request, `/lessons/${lessonId}/quiz-attempts`);
}
