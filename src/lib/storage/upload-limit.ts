/**
 * Upload size limit — shared by `next.config.ts` (Server Action body limit,
 * evaluated at build/start) and the runtime validation in
 * `features/admin/schemas.ts`. Both read `DOCUMENT_MAX_UPLOAD_MB` through
 * this ONE parser, so they can only diverge if the variable changes between
 * build and runtime (documented in docs/SETUP.md).
 *
 * Dependency-free on purpose: next.config.ts must be loadable without the
 * app's runtime modules.
 */

export const DEFAULT_MAX_UPLOAD_MB = 20;
export const MIN_MAX_UPLOAD_MB = 1;
export const MAX_MAX_UPLOAD_MB = 100;

/** Parses the env value; invalid/out-of-range values fall back to the default. */
export function parseMaxUploadMb(raw: string | undefined): number {
  const mb = Number(raw);
  return Number.isInteger(mb) && mb >= MIN_MAX_UPLOAD_MB && mb <= MAX_MAX_UPLOAD_MB ? mb : DEFAULT_MAX_UPLOAD_MB;
}

export function getMaxUploadMb(raw: string | undefined = process.env.DOCUMENT_MAX_UPLOAD_MB): number {
  return parseMaxUploadMb(raw);
}

export function getMaxUploadBytes(raw: string | undefined = process.env.DOCUMENT_MAX_UPLOAD_MB): number {
  return parseMaxUploadMb(raw) * 1024 * 1024;
}

/**
 * Body limit for Next.js server actions. Slightly above the file limit so
 * a maximum-size PDF plus the other multipart fields still fits; the
 * application check (`validatePdfFile`) enforces the exact file cap.
 */
export function serverActionBodySizeLimit(raw: string | undefined = process.env.DOCUMENT_MAX_UPLOAD_MB): `${number}mb` {
  return `${parseMaxUploadMb(raw) + 1}mb`;
}
