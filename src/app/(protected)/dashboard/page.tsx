import type { Metadata } from "next";
import { Mail } from "lucide-react";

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
import { requireUser } from "@/features/auth/guards";

export const metadata: Metadata = {
  title: "Dashboard",
};

/**
 * Temporary dashboard (Phase 2).
 *
 * Confirms the authenticated session server-side and shows the signed-in
 * email. Replaced by the full student dashboard in Phase 5.
 */
export default async function DashboardPage() {
  const user = await requireUser();

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">
            Welcome to ExamForge AI
          </CardTitle>
          <CardDescription>
            You are signed in and your session is protected.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3">
            <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Signed in as</p>
              <p className="truncate text-sm font-medium">{user.email}</p>
            </div>
          </div>

          <Alert>
            <AlertTitle>The full dashboard is coming in Phase 5</AlertTitle>
            <AlertDescription>
              Your academic profile, recently generated answers, recent
              quizzes, and quick actions will appear here.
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
