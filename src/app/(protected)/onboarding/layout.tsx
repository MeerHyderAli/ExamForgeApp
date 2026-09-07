import type { ReactNode } from "react";

import { AppHeader } from "@/components/layout/app-header";
import { requireUser } from "@/features/auth/guards";

/** Minimal chrome for onboarding: logo + sign out, no app navigation. */
export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <AppHeader email={user.email ?? ""} showNav={false} />
      <main className="flex-1">{children}</main>
    </>
  );
}
