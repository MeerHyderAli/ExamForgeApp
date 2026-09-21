import JSZip from "jszip";

import { sanitizeFileName } from "@/features/admin/schemas";

import { PYQ_UPLOAD_LIMITS } from "./schemas";

export type ImportStatus = "valid" | "invalid" | "duplicate" | "unsupported";

export interface ImportCandidate {
  sourcePath: string;
  filename: string;
  bytes: Uint8Array;
  status: ImportStatus;
  fileType: string;
  size: number;
  warnings: string[];
  error?: string;
}

export interface ImportPreviewItem {
  filename: string;
  fileType: string;
  size: number;
  status: ImportStatus;
  warnings: string[];
  error?: string;
  checksum?: string;
}

export interface ArchiveAnalysis {
  ok: boolean;
  items: ImportCandidate[];
  message?: string;
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];
const ZIP_MAGIC = [0x50, 0x4b];
const NESTED_ARCHIVE_EXT = /\.(zip|rar|7z|tar|tgz|gz|bz2|xz)$/i;
const UNSUPPORTED_DANGEROUS_EXT = /\.(exe|dll|bat|cmd|com|scr|ps1|sh|js|mjs|cjs|ts|tsx|jsx|html?|svg|xml|php|jar|msi)$/i;

function hasMagic(bytes: Uint8Array, magic: readonly number[]): boolean {
  return magic.every((b, i) => bytes[i] === b);
}

function normalizedPath(path: string): { ok: true; segments: string[] } | { ok: false; reason: string } {
  const raw = path.replace(/\\/g, "/");
  if (!raw || /[\0\x00-\x1f]/.test(raw)) return { ok: false, reason: "The ZIP contains an unsafe filename." };
  if (raw.startsWith("/") || raw.startsWith("//")) return { ok: false, reason: "Absolute paths are not allowed in ZIP files." };
  if (/^[a-zA-Z]:\//.test(raw)) return { ok: false, reason: "Windows drive paths are not allowed in ZIP files." };
  const segments = raw.split("/").filter(Boolean);
  if (segments.some((s) => s === "." || s === "..")) return { ok: false, reason: "Path traversal is not allowed in ZIP files." };
  if (segments.length > PYQ_UPLOAD_LIMITS.maxNestingDepth) return { ok: false, reason: `ZIP nesting depth exceeds ${PYQ_UPLOAD_LIMITS.maxNestingDepth}.` };
  return { ok: true, segments };
}

export function validatePdfBytes(input: { name: string; bytes: Uint8Array }): Omit<ImportCandidate, "sourcePath"> {
  const filename = sanitizeFileName(input.name);
  const size = input.bytes.byteLength;
  const warnings: string[] = [];
  if (!filename) {
    return { filename: "file.pdf", bytes: input.bytes, status: "invalid", fileType: "PDF", size, warnings, error: "Filename is empty after sanitization." };
  }
  if (NESTED_ARCHIVE_EXT.test(filename)) {
    return { filename, bytes: input.bytes, status: "invalid", fileType: "Archive", size, warnings, error: "Nested archives are not allowed." };
  }
  if (UNSUPPORTED_DANGEROUS_EXT.test(filename)) {
    return { filename, bytes: input.bytes, status: "unsupported", fileType: "Unsupported", size, warnings, error: "Executable, script, HTML and SVG files are not allowed." };
  }
  if (!/\.pdf$/i.test(filename)) {
    return { filename, bytes: input.bytes, status: "unsupported", fileType: "Unsupported", size, warnings, error: "Only PDF files are supported." };
  }
  if (size <= 0) {
    return { filename, bytes: input.bytes, status: "invalid", fileType: "PDF", size, warnings, error: "The PDF is empty." };
  }
  if (size > PYQ_UPLOAD_LIMITS.maxIndividualFileBytes) {
    return { filename, bytes: input.bytes, status: "invalid", fileType: "PDF", size, warnings, error: "The PDF exceeds the per-file size limit." };
  }
  if (!hasMagic(input.bytes, PDF_MAGIC)) {
    return { filename, bytes: input.bytes, status: "invalid", fileType: "PDF", size, warnings, error: "The file extension says PDF, but the content is not a valid PDF header." };
  }
  return { filename, bytes: input.bytes, status: "valid", fileType: "PDF", size, warnings };
}

function zipSizes(entry: JSZip.JSZipObject): { compressed?: number; uncompressed?: number } {
  const data = (entry as unknown as { _data?: { compressedSize?: number; uncompressedSize?: number } })._data;
  return { compressed: data?.compressedSize, uncompressed: data?.uncompressedSize };
}

function originalZipName(entry: JSZip.JSZipObject): string {
  // JSZip sanitizes `..` segments into a safe `name`, but keeps the original
  // attack string on `unsafeOriginalName`. Security checks must inspect that.
  return (entry as JSZip.JSZipObject & { unsafeOriginalName?: string }).unsafeOriginalName ?? entry.name;
}

export async function analyzeZipArchive(input: { name: string; bytes: Uint8Array }): Promise<ArchiveAnalysis> {
  if (!/\.zip$/i.test(input.name)) return { ok: false, items: [], message: "Please upload a .zip archive." };
  if (input.bytes.byteLength <= 0) return { ok: false, items: [], message: "The ZIP archive is empty." };
  if (input.bytes.byteLength > PYQ_UPLOAD_LIMITS.maxZipBytes) return { ok: false, items: [], message: "The ZIP archive exceeds the upload size limit." };
  if (!hasMagic(input.bytes, ZIP_MAGIC)) return { ok: false, items: [], message: "The uploaded file is not a valid ZIP archive." };

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(input.bytes, { checkCRC32: true });
  } catch {
    return { ok: false, items: [], message: "The ZIP archive is malformed or corrupted." };
  }

  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length === 0) return { ok: false, items: [], message: "The ZIP archive does not contain any files." };
  if (entries.length > PYQ_UPLOAD_LIMITS.maxFiles) return { ok: false, items: [], message: `The ZIP contains ${entries.length} files; the limit is ${PYQ_UPLOAD_LIMITS.maxFiles}.` };

  const seen = new Set<string>();
  let totalExpected = 0;
  for (const entry of entries) {
    const rawName = originalZipName(entry);
    const path = normalizedPath(rawName);
    if (!path.ok) return { ok: false, items: [], message: path.reason };
    const filename = sanitizeFileName(path.segments.at(-1) ?? rawName);
    const key = filename.toLowerCase();
    if (seen.has(key)) return { ok: false, items: [], message: `Duplicate filename in ZIP: ${filename}.` };
    seen.add(key);
    if (NESTED_ARCHIVE_EXT.test(filename)) return { ok: false, items: [], message: "Nested archives are not allowed inside PYQ ZIP uploads." };
    const sizes = zipSizes(entry);
    if (typeof sizes.uncompressed === "number") totalExpected += sizes.uncompressed;
    if (typeof sizes.compressed === "number" && sizes.compressed > 0 && typeof sizes.uncompressed === "number") {
      const ratio = sizes.uncompressed / sizes.compressed;
      if (ratio > PYQ_UPLOAD_LIMITS.maxCompressionRatio) return { ok: false, items: [], message: "The ZIP compression ratio is too high." };
    }
    if (totalExpected > PYQ_UPLOAD_LIMITS.maxExtractedBytes) return { ok: false, items: [], message: "The ZIP extracted size exceeds the limit." };
  }

  const items: ImportCandidate[] = [];
  let totalExtracted = 0;
  for (const entry of entries) {
    const rawName = originalZipName(entry);
    const path = normalizedPath(rawName);
    if (!path.ok) return { ok: false, items: [], message: path.reason };
    const leaf = path.segments.at(-1) ?? rawName;
    let bytes: Uint8Array;
    try {
      bytes = await entry.async("uint8array");
    } catch {
      return { ok: false, items: [], message: `Could not extract ${leaf}; the ZIP entry is corrupted.` };
    }
    totalExtracted += bytes.byteLength;
    if (totalExtracted > PYQ_UPLOAD_LIMITS.maxExtractedBytes) return { ok: false, items: [], message: "The ZIP extracted size exceeds the limit." };
    if (totalExtracted / Math.max(1, input.bytes.byteLength) > PYQ_UPLOAD_LIMITS.maxCompressionRatio) return { ok: false, items: [], message: "The ZIP compression ratio is too high." };
    items.push({ sourcePath: rawName, ...validatePdfBytes({ name: leaf, bytes }) });
  }

  return { ok: true, items };
}

export function analyzePdfFiles(files: { name: string; bytes: Uint8Array }[]): ImportCandidate[] {
  const seen = new Map<string, number>();
  const items = files.slice(0, PYQ_UPLOAD_LIMITS.maxMultiPdfFiles + 1).map((file) => ({ sourcePath: file.name, ...validatePdfBytes(file) }));
  if (files.length > PYQ_UPLOAD_LIMITS.maxMultiPdfFiles) {
    return [{
      sourcePath: "multiple-pdf-upload",
      filename: "multiple-pdf-upload",
      bytes: new Uint8Array(),
      status: "invalid",
      fileType: "PDF",
      size: 0,
      warnings: [],
      error: `Select at most ${PYQ_UPLOAD_LIMITS.maxMultiPdfFiles} PDFs at once.`,
    }];
  }
  return items.map((item) => {
    const key = item.filename.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count > 0 && item.status === "valid") return { ...item, status: "duplicate" as const, error: "Duplicate filename in this upload." };
    return item;
  });
}

export function toPreviewItem(item: ImportCandidate, checksum?: string): ImportPreviewItem {
  const { filename, fileType, size, status, warnings, error } = item;
  return { filename, fileType, size, status, warnings, error, checksum };
}
