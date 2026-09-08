import { z } from "zod";

import { StorageConfigurationError } from "./types";

/**
 * Centralized storage configuration — the SINGLE place R2 environment
 * variables are read (same philosophy as `lib/ai/config.ts`). Nothing else
 * touches `process.env.R2_*`. None of these are `NEXT_PUBLIC_`, so they can
 * never be bundled for the browser.
 *
 * Private-bucket model: there is deliberately NO public-URL option. Admins
 * reach objects only through short-lived presigned URLs minted server-side
 * after `requireAdmin()`.
 */

const REQUIRED_KEYS = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"] as const;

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
  /**
   * Development/tests only: point the S3 client at a local S3-compatible
   * stub. Never needed for Cloudflare — the endpoint is derived from the
   * account id.
   */
  R2_ENDPOINT: optional.pipe(z.string().url().optional()),
  /** Presigned URL lifetime in seconds (60–3600). Default 900 (15 minutes). */
  R2_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(15 * 60),
});

export type StorageEnv = z.infer<typeof storageEnvSchema>;
export type StorageEnvSource = Partial<Record<keyof StorageEnv, string | undefined>>;

export interface StorageConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Account-specific S3 endpoint: https://<account>.r2.cloudflarestorage.com */
  endpoint: string;
  urlTtlSeconds: number;
}

function readEnv(): StorageEnvSource {
  return {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_ENDPOINT: process.env.R2_ENDPOINT,
    R2_URL_TTL_SECONDS: process.env.R2_URL_TTL_SECONDS,
  };
}

export type StorageStatus =
  /** No R2 variable set at all — feature is simply off. */
  | { state: "unconfigured" }
  /** Some variables set, others missing/invalid — an operator mistake. `problems` = variable names only. */
  | { state: "misconfigured"; problems: string[] }
  | { state: "ready"; config: StorageConfig };

/**
 * Classifies the environment without throwing. Distinguishes "not set up"
 * (expected in development) from "partially set up" (a mistake that should
 * be surfaced to the admin) — a partially configured client is never built.
 */
export function getStorageStatus(env: StorageEnvSource = readEnv()): StorageStatus {
  const anySet = REQUIRED_KEYS.some((k) => (env[k] ?? "").trim() !== "");
  const parsed = storageEnvSchema.safeParse(env);
  if (parsed.success) {
    const e = parsed.data;
    return {
      state: "ready",
      config: {
        accountId: e.R2_ACCOUNT_ID,
        accessKeyId: e.R2_ACCESS_KEY_ID,
        secretAccessKey: e.R2_SECRET_ACCESS_KEY,
        bucket: e.R2_BUCKET_NAME,
        endpoint: e.R2_ENDPOINT ?? `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        urlTtlSeconds: e.R2_URL_TTL_SECONDS,
      },
    };
  }
  if (!anySet) return { state: "unconfigured" };
  const problems = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "(root)")))];
  return { state: "misconfigured", problems };
}

/** True only when every required R2 variable is present and valid (cheap, never throws). */
export function isStorageConfigured(env: StorageEnvSource = readEnv()): boolean {
  return getStorageStatus(env).state === "ready";
}

/**
 * Returns the validated storage configuration or throws
 * `StorageConfigurationError` naming the offending variables (names only,
 * never values). Callers must not forward the message to users.
 */
export function getStorageConfig(env: StorageEnvSource = readEnv()): StorageConfig {
  const status = getStorageStatus(env);
  if (status.state === "ready") return status.config;
  const detail = status.state === "misconfigured" ? `check ${status.problems.join(", ")}` : "no R2 variables set";
  throw new StorageConfigurationError(`Document storage is not configured — ${detail}`);
}
