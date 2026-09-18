import type { ReactNode } from "react";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { RouteTransitionFeedback } from "@/components/layout/route-transition-feedback";
import { requireOnboardedUser } from "@/features/profile/guards";
import { isAdminProfile } from "@/types";

export const dynamic = "force-dynamic";

/**
 * Layout for authenticated routes that also require a completed academic
 * profile. Users who haven't finished onboarding are sent to /onboarding.
 * Renders the full app chrome: desktop sidebar, sticky header, mobile tab bar.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, profile } = await requireOnboardedUser();
  const isAdmin = isAdminProfile(profile);

  return (
    <div className="flex min-h-svh">
      <AppSidebar isAdmin={isAdmin} />
      <RouteTransitionFeedback />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader email={user.email ?? profile.email ?? ""} name={profile.full_name} isAdmin={isAdmin} />
        {/* bottom padding keeps content clear of the floating mobile tab bar */}
        <main id="main" className="fade-in flex-1 pb-24 md:pb-0">
          {children}
        </main>
      </div>
    </div>
  );
}
