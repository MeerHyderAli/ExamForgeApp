/**
 * Phase 46 — R2 failure-mode bounds.
 *
 * The private bucket is reached through the S3 handler, whose Node defaults
 * wait forever. These tests pin the explicit connection/request timeouts so a
 * stalled storage connection can never hold a signed-URL, upload or download
 * request open indefinitely, and pin the header sanitisation that keeps
 * attacker-supplied file names out of Content-Disposition.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { S3Client } from "@aws-sdk/client-s3";

import {
  R2_CONNECTION_TIMEOUT_MS,
  R2_REQUEST_TIMEOUT_MS,
  r2ClientConfig,
  safeFilename,
} from "@/lib/storage/r2";
import type { StorageConfig } from "@/lib/storage/config";

const config: StorageConfig = {
  accountId: "account123",
  accessKeyId: "access-key",
  secretAccessKey: "secret-key",
  bucket: "examforge-test",
  endpoint: "https://account123.r2.cloudflarestorage.com",
  urlTtlSeconds: 900,
};

describe("R2 client bounds", () => {
  it("declares finite, sane connection and request timeouts", () => {
    assert.ok(R2_CONNECTION_TIMEOUT_MS > 0 && R2_CONNECTION_TIMEOUT_MS <= 15_000);
    assert.ok(R2_REQUEST_TIMEOUT_MS > R2_CONNECTION_TIMEOUT_MS && R2_REQUEST_TIMEOUT_MS <= 60_000);
    const handler = r2ClientConfig(config).requestHandler;
    assert.equal(handler.connectionTimeout, R2_CONNECTION_TIMEOUT_MS);
    assert.equal(handler.requestTimeout, R2_REQUEST_TIMEOUT_MS);
  });

  it("applies those timeouts to the real S3 request handler", async () => {
    const client = new S3Client(r2ClientConfig(config));
    const handler = client.config.requestHandler as unknown as {
      config?: { connectionTimeout?: number; requestTimeout?: number };
      configProvider?: Promise<{ connectionTimeout?: number; requestTimeout?: number }>;
    };
    const resolved = handler.config ?? (await handler.configProvider);
    assert.equal(resolved?.connectionTimeout, R2_CONNECTION_TIMEOUT_MS);
    assert.equal(resolved?.requestTimeout, R2_REQUEST_TIMEOUT_MS);
  });

  it("keeps credentials and bucket private to the server client config", () => {
    const built = r2ClientConfig(config);
    assert.equal(built.credentials.accessKeyId, config.accessKeyId);
    // Nothing in the module is NEXT_PUBLIC_; assert the secret is not leaked
    // into any string-serialisable field other than the credentials object.
    const { credentials: _credentials, requestHandler: _requestHandler, ...rest } = built;
    assert.equal(JSON.stringify(rest).includes(config.secretAccessKey), false);
  });
});

describe("R2 Content-Disposition file names", () => {
  it("strips quotes, path separators and control characters", () => {
    assert.equal(safeFilename('bad"name/with\\path:*?<>|.pdf'), "badnamewithpath.pdf");
    assert.equal(safeFilename("notes\u0000\u001b.pdf"), "notes.pdf");
    assert.equal(safeFilename("  spaced.pdf  "), "spaced.pdf");
  });

  it("never returns an empty header value and bounds the length", () => {
    assert.equal(safeFilename(""), "document");
    assert.equal(safeFilename("�������"), "document");
    assert.ok(safeFilename("a".repeat(500)).length <= 120);
  });
});
