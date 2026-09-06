import type { Metadata } from "next";

import { SignupForm } from "@/features/auth/signup-form";
import { requireGuest } from "@/features/auth/guards";

export const metadata: Metadata = {
  title: "Sign up",
};

// Reads the session (to redirect signed-in users); render per request.
export const dynamic = "force-dynamic";

export default async function SignupPage() {
  // Already signed in? Straight to the dashboard.
  await requireGuest();

  return <SignupForm />;
}
