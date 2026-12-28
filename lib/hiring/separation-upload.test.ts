/**
 * Files sent with a separation request: which are allowed and what a failed
 * upload means. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AxiosError, CanceledError, type AxiosResponse } from "axios";
import {
  FILE_ACCEPT,
  MAX_FILE_BYTES,
  fileProblem,
  isZipFile,
  splitFiles,
  uploadFailure,
} from "./separation-upload";

const file = (name: string, size = 1000) => ({ name, size });

function answered(status: number, data: unknown): AxiosError {
  const response = { status, data } as AxiosResponse;
  return new AxiosError(`Request failed with status code ${status}`, "ERR", undefined, null, response);
}

describe("fileProblem", () => {
  it("allows every type the hiring service takes, in any letter case", () => {
    for (const name of ["a.pdf", "a.jpg", "a.jpeg", "a.png", "a.doc", "a.docx", "a.zip", "A.ZIP", "a.Pdf"]) {
      assert.equal(fileProblem(file(name)), null, name);
    }
  });

  it("refuses everything else", () => {
    for (const name of ["a.rar", "a.7z", "a.exe", "a.gif", "a.zip.exe", "a.xzip", "zip", "folder", ""]) {
      assert.equal(fileProblem(file(name)), "type", name);
    }
  });

  it("allows exactly 20 MB and refuses one byte more", () => {
    assert.equal(fileProblem(file("a.zip", MAX_FILE_BYTES)), null);
    assert.equal(fileProblem(file("a.zip", MAX_FILE_BYTES + 1)), "size");
  });

  it("names the type first when both are wrong", () => {
    assert.equal(fileProblem(file("a.rar", MAX_FILE_BYTES + 1)), "type");
  });

  it("offers in the picker only what it allows", () => {
    for (const extension of FILE_ACCEPT.split(",")) {
      assert.equal(fileProblem(file(`a${extension}`)), null, extension);
    }
  });
});

describe("splitFiles", () => {
  it("keeps the good files in order and names the refused ones", () => {
    const pdf = file("letter.pdf");
    const zip = file("folder.zip");
    assert.deepEqual(splitFiles([pdf, file("tool.exe"), zip, file("big.zip", MAX_FILE_BYTES + 1)]), {
      accepted: [pdf, zip],
      refused: [
        { name: "tool.exe", problem: "type" },
        { name: "big.zip", problem: "size" },
      ],
    });
  });

  it("has nothing to say about an empty selection", () => {
    assert.deepEqual(splitFiles([]), { accepted: [], refused: [] });
  });
});

describe("isZipFile", () => {
  it("reads the name's ending", () => {
    assert.equal(isZipFile("Folder.ZIP"), true);
    assert.equal(isZipFile("zip.pdf"), false);
  });
});

describe("uploadFailure", () => {
  it("cannot tell whether it was saved when no answer came back", () => {
    assert.equal(uploadFailure(new AxiosError("timeout of 1ms exceeded", "ECONNABORTED")), "unconfirmed");
    assert.equal(uploadFailure(new AxiosError("Network Error", "ERR_NETWORK")), "unconfirmed");
  });

  it("cannot tell after our own proxy gave up either", () => {
    const body = { success: false, error: { code: "TIMEOUT", message: "Upstream request timed out" } };
    assert.equal(uploadFailure(answered(504, body)), "unconfirmed");
    assert.equal(uploadFailure(answered(502, body)), "unconfirmed");
    assert.equal(uploadFailure(answered(524, "<html></html>")), "unconfirmed");
    assert.equal(uploadFailure(answered(504, null)), "unconfirmed");
  });

  it("says so when the whole upload was too large", () => {
    assert.equal(uploadFailure(answered(413, "<html></html>")), "tooLarge");
    assert.equal(uploadFailure(answered(413, { message: "The POST data is too large." })), "tooLarge");
  });

  it("leaves an explained refusal alone", () => {
    assert.equal(uploadFailure(answered(422, { message: "Invalid", errors: {} })), null);
    assert.equal(uploadFailure(answered(502, { message: "Sign-in service is down." })), null);
    assert.equal(uploadFailure(answered(500, "<html></html>")), null);
    assert.equal(uploadFailure(new CanceledError("canceled")), null);
    assert.equal(uploadFailure(new Error("Not logged in.")), null);
  });
});
