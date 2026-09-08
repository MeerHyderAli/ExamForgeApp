import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Admin PDF uploads (Phase 11A) go through a server action; keep this
      // in step with DOCUMENT_MAX_UPLOAD_MB (default 20 MB, max 100 MB).
      bodySizeLimit: "100mb",
    },
  },
};

export default nextConfig;
