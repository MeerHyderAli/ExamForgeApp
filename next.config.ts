import type { NextConfig } from "next";

import { serverActionBodySizeLimit } from "./src/lib/storage/upload-limit";

const nextConfig: NextConfig = {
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
