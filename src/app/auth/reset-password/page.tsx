import type { Metadata } from "next";

import { ResetPasswordForm } from "@/features/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Reset password",
};

export default function ResetPasswordPage() {
  // The form exchanges the link's one-time code client-side and reports
  // invalid/expired links with a clear state.
  return <ResetPasswordForm />;
}
