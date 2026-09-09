/**
 * Storage abstraction for raw academic documents (Phase 11A).
 *
 * Feature code depends ONLY on `DocumentStorage`; the concrete provider
 * (Cloudflare R2 via the S3 API) lives in `./r2.ts`. Tests inject an
 * in-memory implementation, so no cloud credentials are ever required.
 */

export interface StoredObject {
  key: string;
}

export interface DocumentStorage {
  /** Human-readable provider id, stored in `document_sources.storage_provider`. */
  readonly provider: "r2";
  /** Uploads bytes under `key` (overwrites silently — keys are unique per document id). */
  uploadDocument(params: {
    key: string;
    body: Uint8Array;
    contentType: string;
    /** Extra object metadata (ASCII only; never secrets). */
    metadata?: Record<string, string>;
  }): Promise<StoredObject>;
  /**
   * Server-side read of the raw bytes (Phase 11B processing). Never exposed
   * to clients; resolves `null` when the object does not exist.
   */
  downloadDocument(key: string): Promise<Uint8Array | null>;
  /** Deletes the object; resolving means the object no longer exists (missing objects are fine). */
  deleteDocument(key: string): Promise<void>;
  /**
   * Short-lived (presigned) URL for an admin to open the raw PDF. Never a
   * permanent public URL. Implementations cap `expiresInSeconds` at their
   * configured maximum. Returns `null` only if signing is unsupported.
   */
  getDocumentUrl(key: string, options?: DocumentUrlOptions): Promise<string | null>;
}

export interface DocumentUrlOptions {
  expiresInSeconds?: number;
  /**
   * Ask the provider to serve the object as an attachment with this file
   * name (signed into the URL, so it cannot be altered by the client).
   * Omit for inline viewing.
   */
  downloadAs?: string;
}

/** Thrown when the storage provider is missing required environment variables. */
export class StorageConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageConfigurationError";
  }
}

/** Thrown when a storage operation fails (details are for server logs only). */
export class StorageOperationError extends Error {
  constructor(
    readonly operation: "upload" | "download" | "delete" | "url",
    message: string,
    readonly cause?: unknown
  ) {
    super(message);
    this.name = "StorageOperationError";
  }
}
