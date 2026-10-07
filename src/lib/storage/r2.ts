import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { getStorageConfig, type StorageConfig } from "./config";
import { type DocumentStorage, StorageOperationError } from "./types";

/**
 * Cloudflare R2 implementation of `DocumentStorage` via the S3-compatible
 * API. Server-only: the secret key never leaves this module.
 *
 * The bucket is private. `getDocumentUrl` ALWAYS returns a short-lived
 * presigned GET URL (default 15 minutes, `R2_URL_TTL_SECONDS`); there is no
 * permanent/public URL path. The endpoint is the account-specific
 * `https://<account>.r2.cloudflarestorage.com`, built in `config.ts`.
 */

/** ASCII-only, quote/control-free file name for a Content-Disposition header. */
export function safeFilename(name: string): string {
  const cleaned = name
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/["\\/:*?<>|]/g, "")
    .trim()
    .slice(0, 120);
  return cleaned || "document";
}

/**
 * Bounded network behaviour for every R2 call. Without these the SDK's Node
 * handler waits forever, so one stalled storage connection could hold an
 * upload, download or presign request open indefinitely.
 */
export const R2_CONNECTION_TIMEOUT_MS = 5_000;
export const R2_REQUEST_TIMEOUT_MS = 30_000;

/** Shared S3 client options, exported so the bounds stay regression-tested. */
export function r2ClientConfig(config: StorageConfig) {
  return {
    region: "auto" as const,
    endpoint: config.endpoint,
    // Path-style keeps custom endpoints (local stubs) working; R2 accepts both.
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    requestHandler: {
      connectionTimeout: R2_CONNECTION_TIMEOUT_MS,
      requestTimeout: R2_REQUEST_TIMEOUT_MS,
    },
  };
}

export function createR2Storage(config: StorageConfig = getStorageConfig()): DocumentStorage {
  const client = new S3Client(r2ClientConfig(config));
  const Bucket = config.bucket;

  return {
    provider: "r2",

    async uploadDocument({ key, body, contentType, metadata }) {
      try {
        await client.send(
          new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType, Metadata: metadata })
        );
        return { key };
      } catch (cause) {
        throw new StorageOperationError("upload", `R2 upload failed for ${key}`, cause);
      }
    },

    async downloadDocument(key) {
      try {
        const res = await client.send(new GetObjectCommand({ Bucket, Key: key }));
        if (!res.Body) return null;
        return await res.Body.transformToByteArray();
      } catch (cause) {
        const name = (cause as { name?: string; $metadata?: { httpStatusCode?: number } })?.name;
        const status = (cause as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
        if (name === "NoSuchKey" || name === "NotFound" || status === 404) return null;
        throw new StorageOperationError("download", `R2 download failed for ${key}`, cause);
      }
    },

    async deleteDocument(key) {
      try {
        // S3 DeleteObject is idempotent: a missing key is a successful delete.
        await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
      } catch (cause) {
        throw new StorageOperationError("delete", `R2 delete failed for ${key}`, cause);
      }
    },

    async getDocumentUrl(key, options) {
      try {
        const ResponseContentDisposition = options?.downloadAs
          ? `attachment; filename="${safeFilename(options.downloadAs)}"`
          : undefined;
        return await getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key, ResponseContentDisposition }), {
          expiresIn: Math.min(options?.expiresInSeconds ?? config.urlTtlSeconds, config.urlTtlSeconds),
        });
      } catch (cause) {
        throw new StorageOperationError("url", `R2 presign failed for ${key}`, cause);
      }
    },
  };
}
