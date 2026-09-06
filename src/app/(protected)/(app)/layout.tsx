import type { ReactNode } from "react";

import { requireOnboardedUser } from "@/features/profile/guards";

export const dynamic = "force-dynamic";

/**
 * Layout for authenticated routes that also require a completed academic
 * profile (dashboard, ask, quiz, saved, profile). Users who haven't
 * finished onboarding are sent to /onboarding. The parent `(protected)`
 * layout has already ensured a session exists.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireOnboardedUser();
  return <>{children}</>;
}
