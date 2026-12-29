import { NextRequest } from "next/server";
import {
  DATA_BASE_URL,
  errorResponse,
  fetchWithTimeout,
  getUpstreamAuth,
  handleFetchError,
  handleUpstreamError,
  proxyJsonResponse,
  validateAuth,
} from "../../manual-import/_lib/route-utils";

/** Data reads and saves every report of the batch before it answers. */
const UPLOAD_TIMEOUT_MS = 120_000;

export async function POST(request: NextRequest) {
  const authError = validateAuth(request);
  if (authError) return authError;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return errorResponse("INVALID_PARAM", "Invalid form data in request body.", 400);
  }

  const upstreamFormData = new FormData();
  for (const file of formData.getAll("files")) {
    if (file instanceof File) upstreamFormData.append("files[]", file, file.name);
  }

  try {
    // Not retried here: a 429 has to reach the page, which waits before the next batch.
    const response = await fetchWithTimeout(
      `${DATA_BASE_URL}/goer-reviews/upload`,
      {
        method: "POST",
        headers: { Accept: "application/json", Authorization: getUpstreamAuth(request) },
        body: upstreamFormData,
      },
      UPLOAD_TIMEOUT_MS
    );

    if (!response.ok) return await handleUpstreamError(response);
    return proxyJsonResponse(await response.text(), response.status);
  } catch (error) {
    return handleFetchError(error);
  }
}
