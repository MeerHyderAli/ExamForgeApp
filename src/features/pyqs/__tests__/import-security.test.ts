import assert from "node:assert/strict";
import test from "node:test";

import JSZip from "jszip";

import { buildPyqStorageKey } from "@/features/pyqs/admin-core";
import { analyzePdfFiles, analyzeZipArchive, validatePdfBytes } from "@/features/pyqs/import";
import { PYQ_UPLOAD_LIMITS } from "@/features/pyqs/schemas";

const pdf = (body = "1 0 obj\n<<>>\nendobj\n%%EOF") => new TextEncoder().encode(`%PDF-1.7\n${body}`);

async function zipOf(entries: Record<string, Uint8Array | string>) {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(entries)) zip.file(name, content);
  return new Uint8Array(await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
}

test("valid ZIP imports PDF entries and rejects unsupported entries without trusting MIME", async () => {
  const bytes = await zipOf({ "BCS501.pdf": pdf(), "notes.txt": "hello" });
  const result = await analyzeZipArchive({ name: "papers.zip", bytes });
  assert.equal(result.ok, true);
  assert.equal(result.items.length, 2);
  assert.equal(result.items.find((i) => i.filename === "BCS501.pdf")?.status, "valid");
  assert.equal(result.items.find((i) => i.filename === "notes.txt")?.status, "unsupported");
});

test("ZIP path traversal is rejected", async () => {
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: await zipOf({ "../evil.pdf": pdf() }) });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /traversal/i);
});

test("ZIP absolute paths are rejected", async () => {
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: await zipOf({ "/tmp/evil.pdf": pdf() }) });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /absolute/i);
});

test("ZIP Windows drive paths are rejected", async () => {
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: await zipOf({ "C:\\temp\\evil.pdf": pdf() }) });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /windows drive/i);
});

test("ZIP nesting depth limit is enforced", async () => {
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: await zipOf({ "a/b/c/d.pdf": pdf() }) });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /nesting depth/i);
});

test("nested archives are rejected", async () => {
  const nested = await zipOf({ "inside.pdf": pdf() });
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: await zipOf({ "nested.zip": nested }) });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /nested archives/i);
});

test("duplicate names inside ZIP are rejected", async () => {
  const zip = new JSZip();
  zip.file("BCS501.pdf", pdf("a"));
  zip.file("bcs501.PDF", pdf("b"));
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: new Uint8Array(await zip.generateAsync({ type: "uint8array" })) });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /duplicate filename/i);
});

test("huge file count is rejected before extraction", async () => {
  const zip = new JSZip();
  for (let i = 0; i < PYQ_UPLOAD_LIMITS.maxFiles + 1; i++) zip.file(`P${i}.pdf`, pdf(String(i)));
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: new Uint8Array(await zip.generateAsync({ type: "uint8array" })) });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /limit/i);
});

test("huge extracted size / compression bomb is rejected", async () => {
  const huge = new Uint8Array(PYQ_UPLOAD_LIMITS.maxExtractedBytes + 1);
  huge.set(pdf(), 0);
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: await zipOf({ "huge.pdf": huge }) });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /extracted size|compression ratio/i);
});

test("invalid ZIP bytes are rejected", async () => {
  const result = await analyzeZipArchive({ name: "papers.zip", bytes: new TextEncoder().encode("not a zip") });
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /not a valid ZIP/i);
});

test("fake PDF extension and HTML/SVG masquerades are invalid", () => {
  const html = validatePdfBytes({ name: "BCS501.pdf", bytes: new TextEncoder().encode("<html>not pdf</html>") });
  assert.equal(html.status, "invalid");
  const svg = validatePdfBytes({ name: "diagram.svg", bytes: new TextEncoder().encode("<svg></svg>") });
  assert.equal(svg.status, "unsupported");
});

test("executable and script extensions are unsupported", () => {
  for (const name of ["run.exe", "script.js", "page.html", "vector.svg"]) {
    assert.equal(validatePdfBytes({ name, bytes: pdf() }).status, "unsupported", name);
  }
});

test("multiple PDF preview detects duplicate names and keeps valid PDFs", () => {
  const items = analyzePdfFiles([
    { name: "BCS501.pdf", bytes: pdf("a") },
    { name: "bcs501.PDF", bytes: pdf("b") },
    { name: "BCS502.pdf", bytes: pdf("c") },
  ]);
  assert.equal(items.filter((i) => i.status === "valid").length, 2);
  assert.equal(items.filter((i) => i.status === "duplicate").length, 1);
});

test("server-generated PYQ storage keys never include uploaded filenames", () => {
  const key = buildPyqStorageKey({
    branchId: "00000000-0000-4000-8000-000000000001",
    collectionId: "00000000-0000-4000-8000-000000000002",
    fileId: "00000000-0000-4000-8000-000000000003",
  });
  assert.equal(key, "pyqs/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000003.pdf");
  assert.equal(key.includes("BCS501"), false);
  assert.match(key, /^pyqs\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/);
});
