import { permanentRedirect } from "next/navigation";

/**
 * /saved → /answers?saved=true (Phase 11E). Saved answers are a view of the
 * single answer library now; this route only preserves old bookmarks and
 * links. Any other query params (subject, module, q, …) are carried over.
 */
export default async function SavedRedirectPage({ searchParams }: PageProps<"/saved">) {
  const raw = await searchParams;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (value !== undefined && k !== "saved") sp.set(k, value);
  }
  sp.set("saved", "true");
  permanentRedirect(`/answers?${sp.toString()}`);
}
