import type { AiProviderName } from "./types";

/**
 * Provider-independent error model.
 *
 * Adapters translate SDK/HTTP failures into these; the runner decides
 * whether to retry or fall back based on `kind`; API routes map them to a
 * single safe user message via `toUserMessage()`.
 */

export type AiErrorKind =
  | "configuration"
  | "authentication"
  | "rate_limit"
  | "timeout"
  | "network"
  | "provider" // provider 5xx / overloaded
  | "response" // malformed / schema-invalid output
  | "unavailable"; // every provider in the chain failed

export const USER_FACING_AI_ERROR =
  "AI generation is temporarily unavailable. Please try again shortly.";

export class AIError extends Error {
  readonly kind: AiErrorKind;
  readonly provider?: AiProviderName;
  /** HTTP-ish status from the provider, when known. */
  readonly status?: number;
  /** Safe to log; never contains keys or raw responses. */
  readonly detail?: string;

  constructor(
    kind: AiErrorKind,
    message: string,
    opts: { provider?: AiProviderName; status?: number; detail?: string; cause?: unknown } = {}
  ) {
    super(message, { cause: opts.cause });
    this.name = "AIError";
    this.kind = kind;
    this.provider = opts.provider;
    this.status = opts.status;
    this.detail = opts.detail;
  }

  /** Transient failures worth trying the next provider for. */
  get fallbackEligible(): boolean {
    return (
      this.kind === "rate_limit" ||
      this.kind === "timeout" ||
      this.kind === "network" ||
      this.kind === "provider"
    );
  }

  /** Transient failures worth ONE retry on the same provider. */
  get retryable(): boolean {
    return this.kind === "network" || this.kind === "provider" || this.kind === "response";
  }
}

type Opts = ConstructorParameters<typeof AIError>[2];

export class AIConfigurationError extends AIError {
  constructor(message: string, opts?: Opts) {
    super("configuration", message, opts);
    this.name = "AIConfigurationError";
  }
}
export class AIAuthenticationError extends AIError {
  constructor(message: string, opts?: Opts) {
    super("authentication", message, opts);
    this.name = "AIAuthenticationError";
  }
}
export class AIRateLimitError extends AIError {
  constructor(message: string, opts?: Opts) {
    super("rate_limit", message, opts);
    this.name = "AIRateLimitError";
  }
}
export class AITimeoutError extends AIError {
  constructor(message: string, opts?: Opts) {
    super("timeout", message, opts);
    this.name = "AITimeoutError";
  }
}
export class AINetworkError extends AIError {
  constructor(message: string, opts?: Opts) {
    super("network", message, opts);
    this.name = "AINetworkError";
  }
}
export class AIProviderError extends AIError {
  constructor(message: string, opts?: Opts) {
    super("provider", message, opts);
    this.name = "AIProviderError";
  }
}
export class AIResponseError extends AIError {
  constructor(message: string, opts?: Opts) {
    super("response", message, opts);
    this.name = "AIResponseError";
  }
}

/** Every provider in the chain failed (or none was usable). */
export class AIProvidersUnavailableError extends AIError {
  readonly attempts: ReadonlyArray<{ provider: AiProviderName; kind: AiErrorKind; detail?: string }>;
  constructor(attempts: AIProvidersUnavailableError["attempts"]) {
    super(
      "unavailable",
      `All AI providers failed (${attempts.map((a) => `${a.provider}:${a.kind}`).join(", ") || "none configured"})`
    );
    this.name = "AIProvidersUnavailableError";
    this.attempts = attempts;
  }
}

/** Map any thrown value to the single message users may see. */
export function toUserMessage(_error?: unknown): string {
  void _error;
  return USER_FACING_AI_ERROR;
}

/**
 * Classify an HTTP status + optional message from ANY provider into an
 * AIError. Shared by all adapters so mapping rules live in one place.
 */
export function errorFromStatus(
  provider: AiProviderName,
  status: number,
  message: string
): AIError {
  const detail = message.slice(0, 200);
  if (status === 401 || status === 403) {
    return new AIAuthenticationError(`${provider}: authentication failed`, { provider, status, detail });
  }
  if (status === 429) {
    return new AIRateLimitError(`${provider}: rate limited`, { provider, status, detail });
  }
  if (status === 408 || status === 504) {
    return new AITimeoutError(`${provider}: upstream timeout`, { provider, status, detail });
  }
  if (status >= 500) {
    return new AIProviderError(`${provider}: server error ${status}`, { provider, status, detail });
  }
  if (status === 400 || status === 404 || status === 422) {
    // Bad model name / malformed request = our bug or config, not transient.
    return new AIConfigurationError(`${provider}: request rejected (${status})`, { provider, status, detail });
  }
  return new AIProviderError(`${provider}: unexpected status ${status}`, { provider, status, detail });
}

/** Wrap fetch/SDK exceptions (abort, DNS, socket) into AIErrors. */
export function errorFromException(provider: AiProviderName, err: unknown): AIError {
  if (err instanceof AIError) return err;
  const e = err as { name?: string; message?: string; code?: string; status?: number };
  if (e?.name === "AbortError" || e?.name === "TimeoutError") {
    return new AITimeoutError(`${provider}: request timed out`, { provider, cause: err });
  }
  if (typeof e?.status === "number") {
    return errorFromStatus(provider, e.status, e.message ?? "");
  }
  const msg = (e?.message ?? String(err)).slice(0, 200);
  if (/fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|network|socket/i.test(msg)) {
    return new AINetworkError(`${provider}: network error`, { provider, detail: msg, cause: err });
  }
  return new AIProviderError(`${provider}: ${msg}`, { provider, detail: msg, cause: err });
}
