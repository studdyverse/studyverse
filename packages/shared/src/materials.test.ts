import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyUpload, createMaterialInputSchema, formatBytes, safeFileName } from "./index";

const MB = 1024 * 1024;

describe("classifyUpload", () => {
  it("accepts allowed types and derives the mime from the extension", () => {
    const pdf = classifyUpload("Thermo notes.PDF", 2 * MB);
    assert.equal(pdf.ok && pdf.mime, "application/pdf");
    assert.equal(pdf.ok && pdf.kind, "PDF");
    const vid = classifyUpload("lesson 1.mp4", 300 * MB);
    assert.equal(vid.ok && vid.kind, "VIDEO");
    assert.equal(classifyUpload("a.docx", 1).ok, true);
  });
  it("rejects executables, scripts and extension-less names", () => {
    for (const name of ["virus.exe", "page.html", "run.js", "noextension", ".pdf", "notes.pdf.exe", "a.svg"]) {
      assert.equal(classifyUpload(name, 1000).ok, false, name);
    }
  });
  it("does not treat prototype keys as extensions", () => {
    assert.equal(classifyUpload("x.constructor", 1000).ok, false);
    assert.equal(classifyUpload("x.__proto__", 1000).ok, false);
  });
  it("enforces per-kind size limits", () => {
    assert.equal(classifyUpload("a.pdf", 101 * MB).ok, false);
    assert.equal(classifyUpload("a.mp4", 1024 * MB).ok, true);
    assert.equal(classifyUpload("a.mp4", 1024 * MB + 1).ok, false);
    assert.equal(classifyUpload("a.png", 21 * MB).ok, false);
    assert.equal(classifyUpload("a.pdf", 0).ok, false);
  });
});

describe("helpers and schemas", () => {
  it("strips folders and control characters from file names", () => {
    assert.equal(safeFileName("C:\\Users\\me\\notes.pdf"), "notes.pdf");
    assert.equal(safeFileName("../../etc/passwd.txt"), "passwd.txt");
    assert.equal(safeFileName('a"b<c>.pdf'), "abc.pdf");
  });
  it("formats sizes", () => {
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(5 * MB), "5 MB");
  });
  it("validates the create input", () => {
    assert.equal(createMaterialInputSchema.safeParse({ title: "Kinematics", subject: "Physics", fileName: "a.pdf", sizeBytes: 10 }).success, true);
    assert.equal(createMaterialInputSchema.safeParse({ title: "K", subject: "Physics", fileName: "a.pdf", sizeBytes: 10 }).success, false);
    assert.equal(createMaterialInputSchema.safeParse({ title: "Kinematics", subject: "P", fileName: "a.pdf", sizeBytes: 10 }).success, false);
  });
});
