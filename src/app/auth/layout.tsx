import type { ReactNode } from "react";
import Link from "next/link";
import { GraduationCap } from "lucide-react";

import { APP_NAME } from "@/lib/constants";

/**
 * Shared shell for the public authentication pages (/auth/*):
 * a small logo linking home, with the auth card centered on the page.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Link
            href="/"
            className="flex items-center gap-2 text-lg font-semibold tracking-tight"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <GraduationCap className="size-4.5" aria-hidden="true" />
            </span>
            {APP_NAME}
          </Link>
        </div>
        {children}
      </div>
    </main>
  );
}
