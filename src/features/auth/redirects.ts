/**
 * Validates a `next` redirect target taken from a URL query parameter.
 *
 * Only same-origin, relative paths are allowed — this prevents open
 * redirect attacks (e.g. `?next=https://evil.example`).
 */
export function safeRedirectPath(
  value: string | string[] | undefined
): string | undefined {
  if (typeof value !== "string") return undefined;
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  if (value.length > 2048) return undefined;
  if (/[\u0000-\u001f]/.test(value)) return undefined;
  return value;
}
