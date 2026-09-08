import "server-only";

import { getStorageStatus } from "./config";
import { createR2Storage } from "./r2";
import type { DocumentStorage } from "./types";

export { getStorageConfig, getStorageStatus, isStorageConfigured, type StorageStatus } from "./config";
export { StorageConfigurationError, StorageOperationError, type DocumentStorage } from "./types";

/**
 * Returns the configured document storage, or `null` when R2 environment
 * variables are absent. Admin pages use `null` to render a clear
 * "storage not configured" state instead of crashing; the rest of the app
 * never calls this.
 */
export function getDocumentStorage(): DocumentStorage | null {
  const status = getStorageStatus();
  if (status.state !== "ready") {
    if (status.state === "misconfigured") console.error("[storage] R2 partially configured — check", status.problems.join(", "));
    return null;
  }
  return createR2Storage(status.config);
}
