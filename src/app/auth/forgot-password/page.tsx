import type { Metadata } from "next";

import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot password",
};

export default function ForgotPasswordPage() {
  // No guest guard here: signed-in users may still want to rotate passwords
  // or use the flow from another device.
  return <ForgotPasswordForm />;
}
