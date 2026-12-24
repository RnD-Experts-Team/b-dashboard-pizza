/**
 * Attachments and "must be read": normalizing, the form <-> payload mapping and
 * the client checks. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeAnnouncement, normalizeSettings } from "./normalize";
import {
  buildCreatePayload,
  buildUpdatePayload,
  emptyFormState,
  formStateFromAnnouncement,
  type FormAttachment,
} from "./payload";
import {
  DOCUMENT_MAX_BYTES,
  attachmentKind,
  requiredAttachmentIds,
  validateDocumentFile,
} from "./attachments";

const file = (id: number, required: boolean) => ({
  id,
  name: `file-${id}.pdf`,
  mime_type: "application/pdf",
  size_bytes: 1000 + id,
  download_required: required,
  url: `https://cdn.example.com/files/${id}.pdf`,
});

const stored = (extra: Record<string, unknown> = {}) =>
  normalizeAnnouncement({
    id: 7,
    title: "Hello",
    body: "<p>Hi</p>",
    settings: { require_reading: true },
    attachments: [file(1, true), file(2, false)],
    ...extra,
  });

const newFile: FormAttachment = {
  source: "new",
  path: "announcements/documents/abc.xlsx",
  name: "plan.xlsx",
  mimeType: "application/vnd.ms-excel",
  sizeBytes: 5000,
  url: "https://cdn.example.com/files/abc.xlsx",
  downloadRequired: true,
};

describe("require_reading", () => {
  it("is on when the server leaves it out (old data)", () => {
    assert.equal(normalizeSettings({}).require_reading, true);
    assert.equal(normalizeAnnouncement({ id: 1 }).settings.require_reading, true);
  });

  it("keeps an explicit false", () => {
    assert.equal(normalizeSettings({ require_reading: false }).require_reading, false);
    assert.equal(normalizeSettings({ require_reading: 0 }).require_reading, false);
  });

  it("is OFF in a new form and is sent (as false) on create", () => {
    const form = emptyFormState();
    assert.equal(form.settings.require_reading, false);
    assert.equal(buildCreatePayload({ ...form, title: "t", body: "<p>b</p>" }).settings?.require_reading, false);
  });

  it("is sent on update only when it changed", () => {
    const a = stored();
    const form = formStateFromAnnouncement(a);
    assert.equal(buildUpdatePayload(a, form).settings, undefined);
    const off = { ...form, settings: { ...form.settings, require_reading: false } };
    assert.deepEqual(buildUpdatePayload(a, off).settings, { require_reading: false });
  });
});

describe("attachments: reading", () => {
  it("is [] when the server sends none", () => {
    assert.deepEqual(normalizeAnnouncement({ id: 1 }).attachments, []);
    assert.deepEqual(normalizeAnnouncement({ id: 1, attachments: null }).attachments, []);
  });

  it("keeps the server's order and drops rows with no id or link", () => {
    const a = normalizeAnnouncement({
      id: 1,
      attachments: [file(5, false), { name: "no id", url: "https://x.test/a.pdf" }, file(3, true), { id: 9 }],
    });
    assert.deepEqual(a.attachments.map((f) => f.id), [5, 3]);
    assert.equal(a.attachments[1].download_required, true);
  });
});

describe("attachments: payloads", () => {
  it("create sends the files in order, or nothing when there are none", () => {
    const base = { ...emptyFormState(), title: "t", body: "<p>b</p>" };
    assert.equal(buildCreatePayload(base).attachments, undefined);
    const payload = buildCreatePayload({ ...base, attachments: [newFile] });
    assert.deepEqual(payload.attachments, [
      { path: "announcements/documents/abc.xlsx", name: "plan.xlsx", download_required: true },
    ]);
  });

  it("update leaves the key out when nothing about the files changed", () => {
    const a = stored();
    assert.equal(buildUpdatePayload(a, formStateFromAnnouncement(a)).attachments, undefined);
  });

  it("update sends the full list when a flag changes", () => {
    const a = stored();
    const form = formStateFromAnnouncement(a);
    const attachments = form.attachments.map((f, i) => (i === 1 && f.source === "existing" ? { ...f, downloadRequired: true } : f));
    assert.deepEqual(buildUpdatePayload(a, { ...form, attachments }).attachments, [
      { id: 1, download_required: true },
      { id: 2, download_required: true },
    ]);
  });

  it("update sends the full list when a file is added, removed or reordered", () => {
    const a = stored();
    const form = formStateFromAnnouncement(a);

    assert.deepEqual(buildUpdatePayload(a, { ...form, attachments: [...form.attachments, newFile] }).attachments, [
      { id: 1, download_required: true },
      { id: 2, download_required: false },
      { path: "announcements/documents/abc.xlsx", name: "plan.xlsx", download_required: true },
    ]);
    assert.deepEqual(buildUpdatePayload(a, { ...form, attachments: [form.attachments[1]] }).attachments, [
      { id: 2, download_required: false },
    ]);
    assert.deepEqual(buildUpdatePayload(a, { ...form, attachments: [...form.attachments].reverse() }).attachments, [
      { id: 2, download_required: false },
      { id: 1, download_required: true },
    ]);
  });

  it("update sends [] when the last file is removed", () => {
    const a = stored();
    assert.deepEqual(buildUpdatePayload(a, { ...formStateFromAnnouncement(a), attachments: [] }).attachments, []);
  });
});

describe("attachments: helpers", () => {
  it("picks the icon kind by extension, then by MIME type", () => {
    assert.equal(attachmentKind({ name: "a.PDF" }), "pdf");
    assert.equal(attachmentKind({ name: "a.docx" }), "word");
    assert.equal(attachmentKind({ name: "a.xlsx" }), "excel");
    assert.equal(attachmentKind({ name: "shifts.csv" }), "excel");
    assert.equal(attachmentKind({ name: "noext", mime_type: "application/pdf" }), "pdf");
    assert.equal(attachmentKind({ name: "a.bin", mime_type: "application/octet-stream" }), "other");
  });

  it("checks extension and size before sending", () => {
    assert.equal(validateDocumentFile({ name: "a.pdf", size: 10 }), null);
    assert.equal(validateDocumentFile({ name: "a.exe", size: 10 })?.code, "unsupportedType");
    assert.equal(validateDocumentFile({ name: "a.pdf", size: 0 })?.code, "emptyFile");
    assert.equal(validateDocumentFile({ name: "a.pdf", size: DOCUMENT_MAX_BYTES })?.code, undefined);
    assert.equal(validateDocumentFile({ name: "a.pdf", size: DOCUMENT_MAX_BYTES + 1 })?.code, "tooLarge");
  });

  it("only counts required files that can be opened", () => {
    const list = [
      file(1, true),
      file(2, false),
      { ...file(3, true), url: "javascript:alert(1)" },
      { ...file(4, true), url: "" },
    ];
    assert.deepEqual(requiredAttachmentIds(list), [1]);
  });
});
