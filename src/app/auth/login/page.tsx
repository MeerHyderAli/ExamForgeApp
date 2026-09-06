import type { Metadata } from "next";

import { LoginForm } from "@/features/auth/login-form";
import { requireGuest } from "@/features/auth/guards";
import { safeRedirectPath } from "@/features/auth/redirects";

export const metadata: Metadata = {
  title: "Log in",
};

// Reads the session (to redirect signed-in users); render per request.
export const dynamic = "force-dynamic";

export default async function LoginPage(props: PageProps<"/auth/login">) {
  const { next } = await props.searchParams;
  const safeNext = safeRedirectPath(next);

  // Already signed in? On to the page they were trying to reach.
  await requireGuest(safeNext);

  return <LoginForm next={safeNext} />;
}
