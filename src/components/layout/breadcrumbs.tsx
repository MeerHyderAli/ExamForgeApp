"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

import { APP_NAV_LINKS } from "./nav-links";

const EXTRA: Record<string, string> = {
  "/saved": "Saved answers",
  "/admin": "Admin",
  "/admin/documents": "Documents",
  "/admin/important-questions": "Important Questions",
  "/quiz/exam": "Exam",
  "/quiz/result": "Result",
};

function labelFor(path: string): string | null {
  const nav = APP_NAV_LINKS.find((l) => l.href === path);
  if (nav) return nav.label;
  if (EXTRA[path]) return EXTRA[path];
  return null;
}

/** Breadcrumb trail derived from the pathname (Dashboard › Section › Page). */
export function Breadcrumbs({ className }: { className?: string }) {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  const crumbs: { href: string; label: string }[] = [];
  let acc = "";
  for (const seg of segments) {
    acc += `/${seg}`;
    const label = labelFor(acc);
    if (label) crumbs.push({ href: acc, label });
    else if (crumbs.length > 0 && /^[0-9a-f-]{20,}$/i.test(seg)) crumbs.push({ href: acc, label: "Details" });
  }
  if (crumbs.length === 0 || crumbs[0].href !== "/dashboard") crumbs.unshift({ href: "/dashboard", label: "Dashboard" });

  return (
    <nav aria-label="Breadcrumb" className={cn("min-w-0 items-center text-sm", className)}>
      <ol className="flex min-w-0 items-center gap-1">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={c.href} className="flex min-w-0 items-center gap-1">
              {i > 0 ? <ChevronRight className="text-muted-foreground/60 size-3.5 shrink-0" aria-hidden="true" /> : null}
              {last ? (
                <span aria-current="page" className="text-foreground truncate font-semibold">
                  {c.label}
                </span>
              ) : (
                <Link href={c.href} className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 truncate rounded outline-none focus-visible:ring-[3px]">
                  {c.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
