import { z } from "zod";

import { StorageConfigurationError } from "./types";

/**
 * Centralized storage configuration — the SINGLE place R2 environment
 * variables are read (same philosophy as `lib/ai/config.ts`). Nothing else
 * touches `process.env.R2_*`. None of these are `NEXT_PUBLIC_`, so they can
 * never be bundled for the browser.
 */

const nonEmpty = z.string().trim().min(1);
const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const storageEnvSchema = z.object({
  R2_ACCOUNT_ID: nonEmpty,
  R2_ACCESS_KEY_ID: nonEmpty,
  R2_SECRET_ACCESS_KEY: nonEmpty,
  R2_BUCKET_NAME: nonEmpty,
  /** Optional: public bucket / custom domain base URL. Presigning is used when absent. */
  R2_PUBLIC_URL: optional.pipe(z.string().url().optional()),
  /** Optional: override the S3 endpoint (local S3-compatible stubs in development/tests). */
  R2_ENDPOINT: optional.pipe(z.string().url().optional()),
});

export type StorageEnv = z.infer<typeof storageEnvSchema>;
export type StorageEnvSource = Partial<Record<keyof StorageEnv, string | undefined>>;

export interface StorageConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
  publicUrl?: string;
}

function readEnv(): StorageEnvSource {
  return {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
    R2_ENDPOINT: process.env.R2_ENDPOINT,
  };
}

/** True when every required R2 variable is present (cheap, never throws). */
export function isStorageConfigured(env: StorageEnvSource = readEnv()): boolean {
  return storageEnvSchema.safeParse(env).success;
}

/**
 * Returns the validated storage configuration or throws
 * `StorageConfigurationError` listing the missing variable NAMES only
 * (never values). Callers must not forward the message to users.
 */
export function getStorageConfig(env: StorageEnvSource = readEnv()): StorageConfig {
  const parsed = storageEnvSchema.safeParse(env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".") || "(root)").join(", ");
    throw new StorageConfigurationError(`Document storage is not configured — check ${missing}`);
  }
  const e = parsed.data;
  return {
    accountId: e.R2_ACCOUNT_ID,
    accessKeyId: e.R2_ACCESS_KEY_ID,
    secretAccessKey: e.R2_SECRET_ACCESS_KEY,
    bucket: e.R2_BUCKET_NAME,
    endpoint: e.R2_ENDPOINT ?? `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    publicUrl: e.R2_PUBLIC_URL?.replace(/\/+$/, ""),
  };
}
