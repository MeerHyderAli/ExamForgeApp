import type { NextConfig } from "next";

import { serverActionBodySizeLimit } from "./src/lib/storage/upload-limit";

/**
 * Static security headers (Phase 22 baseline + Phase 23 HSTS). The
 * Content-Security-Policy is NOT here: it carries a per-request nonce and is
 * set by src/proxy.ts. Framing is not used (X-Frame-Options kept for legacy
 * agents; CSP frame-ancestors is authoritative), and the Permissions-Policy
 * only disables features ExamForge never requests. HSTS is harmless over
 * plain-HTTP local runs (browsers ignore it there) and required in
 * production; `preload` is deliberately omitted (irreversible list).
 */
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  experimental: {
    serverActions: {
      // Admin PDF uploads (Phase 11A) go through a server action. The limit
      // is DOCUMENT_MAX_UPLOAD_MB (+1 MB for the other form fields), read
      // HERE at build/start time and again at runtime by the same parser
      // (src/lib/storage/upload-limit.ts). Changing the variable therefore
      // requires a restart (`next dev`) or rebuild (`next build`).
      bodySizeLimit: serverActionBodySizeLimit(),
    },
  },
};

export default nextConfig;
