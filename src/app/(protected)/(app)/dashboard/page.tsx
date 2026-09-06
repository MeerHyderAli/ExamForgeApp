import type { Metadata } from "next";
import { GraduationCap, Mail } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { logout } from "@/features/auth/actions";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard",
};

/**
 * Temporary dashboard (Phase 4 update).
 *
 * Greets the onboarded student with their name, branch, and semester.
 * The full dashboard (recent answers, quizzes, quick actions) is Phase 5.
 */
export default async function DashboardPage() {
  const { user, profile } = await requireOnboardedUser();

  // Academic labels are optional polish — never fail the page over them.
  const academic = await createClient()
    .then((db) => getProfileWithAcademics(db, user.id))
    .then((p) => p?.academic ?? null)
    .catch(() => null);

  const firstName = profile.full_name?.trim().split(/\s+/)[0] ?? null;
  const academicLine = [
    academic?.branch?.code,
    academic?.semester ? `Semester ${academic.semester.number}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">
            Welcome{firstName ? `, ${firstName}` : ""}!
          </CardTitle>
          <CardDescription>
            {academicLine || "Your academic profile is set up."}
            {academic?.scheme ? ` · ${academic.scheme.name}` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3">
              <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Signed in as</p>
                <p className="truncate text-sm font-medium">{user.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3">
              <GraduationCap className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Studying</p>
                <p className="truncate text-sm font-medium">
                  {academic?.branch?.name ?? "Branch set"}
                </p>
              </div>
            </div>
          </div>

          <Alert>
            <AlertTitle>The full dashboard is coming in Phase 5</AlertTitle>
            <AlertDescription>
              Your recently generated answers, recent quizzes, and quick
              actions will appear here.
            </AlertDescription>
          </Alert>
        </CardContent>
        <CardFooter className="justify-end">
          <form action={logout}>
            <button
              type="submit"
              className="text-sm font-medium text-muted-foreground underline-offset-4 hover:underline"
            >
              Sign out
            </button>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}
