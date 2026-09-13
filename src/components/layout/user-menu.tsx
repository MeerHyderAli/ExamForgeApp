"use client";

import Link from "next/link";
import { BookOpenCheck, ClipboardList, Gauge, History, LifeBuoy, LineChart, LogOut, ShieldCheck, UserRound, Bot } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logout } from "@/features/auth/actions";

function initials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/**
 * Avatar button → name / email, Profile link, (Admin link), Log out.
 * Logout calls the Phase 2 `logout` server action directly.
 * `isAdmin` is decided by the SERVER (profile.role read via RLS) and only
 * controls whether the link is rendered — /admin is guarded independently.
 */
export function UserMenu({ name, email, isAdmin = false }: { name: string | null; email: string; isAdmin?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          aria-label="Open account menu"
        >
          <span
            aria-hidden="true"
            className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-full text-xs font-semibold"
          >
            {initials(name, email)}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium">{name ?? "Student"}</p>
          <p className="text-muted-foreground truncate text-xs">{email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <UserRound />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/assistant">
            <Bot />
            Assistant
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/performance">
            <LineChart />
            Performance
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/study-plan">
            <ClipboardList />
            Study Plan
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/exam-prep">
            <BookOpenCheck />
            Exam Prep
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/readiness">
            <Gauge />
            Readiness
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/progress">
            <History />
            Progress
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/support">
            <LifeBuoy />
            Help &amp; Support
          </Link>
        </DropdownMenuItem>
        {isAdmin && (
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <ShieldCheck />
              Admin
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void logout()}>
          <LogOut />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
