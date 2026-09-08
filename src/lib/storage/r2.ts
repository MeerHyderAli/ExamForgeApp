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
 * Objects are private. `getDocumentUrl` returns either a URL under
 * `R2_PUBLIC_URL` (when the operator chose to expose the bucket) or a
 * short-lived presigned GET URL.
 */

const DEFAULT_URL_TTL_SECONDS = 15 * 60;

export function createR2Storage(config: StorageConfig = getStorageConfig()): DocumentStorage {
  const client = new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    // Path-style keeps custom endpoints (local stubs) working; R2 accepts both.
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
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

    async deleteDocument(key) {
      try {
        // S3 DeleteObject is idempotent: a missing key is a successful delete.
        await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
      } catch (cause) {
        throw new StorageOperationError("delete", `R2 delete failed for ${key}`, cause);
      }
    },

    async getDocumentUrl(key, options) {
      if (config.publicUrl) return `${config.publicUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
      try {
        return await getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key }), {
          expiresIn: options?.expiresInSeconds ?? DEFAULT_URL_TTL_SECONDS,
        });
      } catch (cause) {
        throw new StorageOperationError("url", `R2 presign failed for ${key}`, cause);
      }
    },
  };
}
