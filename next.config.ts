import type { NextConfig } from "next";

import { serverActionBodySizeLimit } from "./src/lib/storage/upload-limit";

/**
 * Baseline security headers (Phase 22 audit). Deliberately conservative:
 * no Content-Security-Policy yet — a CSP needs the real production origins
 * (Supabase URL, R2 signed-URL host) and nonce plumbing for the inline theme
 * boot script, which is Phase 23 deployment hardening. Nothing here can
 * break the app: framing is not used, and the Permissions-Policy only
 * disables features ExamForge never requests.
 */
const SECURITY_HEADERS = [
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
