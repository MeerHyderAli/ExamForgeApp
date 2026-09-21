"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, FileQuestion, FileText, GraduationCap, LayoutDashboard, LifeBuoy, ReceiptIndianRupee, Star, type LucideIcon } from "lucide-react";

import { UserMenu } from "@/components/layout/user-menu";
import { isActivePath } from "@/components/layout/nav-links";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

/**
 * Minimal admin chrome: header + sidebar on desktop, header + compact
 * horizontal nav on mobile. Deliberately separate from the student shell
 * (no bottom tab bar). Rendering here is presentational only — access is
 * enforced by `requireAdmin()` in the admin layout and by every action.
 */

interface AdminLink {
  href: "/admin" | "/admin/academics" | "/admin/documents" | "/admin/pyqs" | "/admin/important-questions" | "/admin/support" | "/admin/billing";
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

const ADMIN_LINKS: readonly AdminLink[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/academics", label: "Academics", icon: GraduationCap },
  { href: "/admin/documents", label: "Documents", icon: FileText },
  { href: "/admin/pyqs", label: "PYQs", icon: FileQuestion },
  { href: "/admin/important-questions", label: "Important Questions", icon: Star },
  { href: "/admin/support", label: "Support", icon: LifeBuoy },
  { href: "/admin/billing", label: "Billing", icon: ReceiptIndianRupee },
];

function NavItems({ orientation }: { orientation: "vertical" | "horizontal" }) {
  const pathname = usePathname();
  return (
    <ul className={cn("flex gap-1", orientation === "vertical" ? "flex-col" : "flex-row overflow-x-auto")}>
      {ADMIN_LINKS.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? pathname === href : isActivePath(pathname, href);
        return (
          <li key={href} className="shrink-0">
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors",
                "hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                active ? "bg-primary/10 text-primary" : "text-muted-foreground"
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </Link>
          </li>
        );
      })}
      <li className="shrink-0">
        <Link
          href="/dashboard"
          className="text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px]"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to Student App
        </Link>
      </li>
    </ul>
  );
}

export function AdminShell({
  name,
  email,
  children,
}: {
  name: string | null;
  email: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="bg-background/80 sticky top-0 z-40 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/admin" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="bg-discovery text-discovery-foreground rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase">Admin</span>
            <span>{APP_NAME}</span>
          </Link>
          <UserMenu name={name} email={email} isAdmin />
        </div>
        <nav aria-label="Admin" className="mx-auto w-full max-w-7xl px-2 pb-2 md:hidden">
          <NavItems orientation="horizontal" />
        </nav>
      </header>
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-8 px-4 py-6 sm:px-6">
        <aside className="hidden w-56 shrink-0 md:block">
          <nav aria-label="Admin" className="bg-card sticky top-20 rounded-xl border p-2">
            <NavItems orientation="vertical" />
          </nav>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
