"use client";

import { useTransition } from "react";
import { Loader2, LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { logout } from "@/features/auth/actions";

import { SettingsSection } from "./settings-section";

/** Reuses the Phase 2 `logout` server action (same one as the header menu). */
export function AccountActions({ memberSince }: { memberSince: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <SettingsSection title="Account" description={`Member since ${memberSince}.`}>
      <Button type="button" variant="outline" disabled={pending} onClick={() => startTransition(() => logout())}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <LogOut aria-hidden />}
        {pending ? "Logging out..." : "Log Out"}
      </Button>
    </SettingsSection>
  );
}
