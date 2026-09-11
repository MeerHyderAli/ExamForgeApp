import { NextResponse } from "next/server";

/**
 * Liveness probe (Phase 23). Answers "is the Next.js server up?" and nothing
 * else: no database, storage or provider calls, no environment values, no
 * version/commit metadata. Dependency health belongs to Phase 27 monitoring.
 * Excluded from the proxy matcher so it never triggers a Supabase round-trip.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
