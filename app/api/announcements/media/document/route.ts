import { NextRequest } from "next/server";
import { DOCUMENT_MAX_BYTES, proxyNotifications, UPLOAD_TIMEOUT_MS } from "../../_lib/proxy";

/**
 * POST /api/announcements/media/document
 * Body: multipart/form-data, field "file" (pdf, doc, docx, xls, xlsx; 25 MB by default)
 * Proxy → POST {NOTIFICATIONS_BASE_URL}/announcements/media/document
 * Returns 201 { path, url, name, mime_type, size_bytes }.
 */
export async function POST(request: NextRequest) {
  return proxyNotifications(request, "/announcements/media/document", {
    method: "POST",
    body: "multipart",
    timeoutMs: UPLOAD_TIMEOUT_MS,
    maxBytes: DOCUMENT_MAX_BYTES,
  });
}
