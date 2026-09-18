"use client";

import { Loader2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Small, honest route-transition feedback for primary navigation. It starts
 * only after a same-origin app-navigation link is clicked and clears when the
 * pathname changes; it does not delay, replace or simulate a completed load.
 * Route-level loading.tsx files provide the actual content skeleton.
 */
export function RouteTransitionFeedback() {
  const pathname = usePathname();
  const [target, setTarget] = useState<{ label: string; pathname: string } | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const source = event.target;
      if (!(source instanceof Element)) return;
      const anchor = source.closest<HTMLAnchorElement>("a[data-app-navigation]");
      if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
      const next = new URL(anchor.href, window.location.href);
      if (next.origin !== window.location.origin || next.pathname === pathname) return;
      setTarget({ label: anchor.dataset.navigationLabel || "page", pathname: next.pathname });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [pathname]);

  // No state update is needed after navigation: a completed target has the
  // current pathname and is simply not rendered. This avoids an extra render
  // in an effect on every route change.
  if (!target || target.pathname === pathname) return <p className="sr-only" aria-live="polite" />;
  return (
    <div data-route-transition role="status" aria-live="polite" className="bg-card/95 text-muted-foreground pointer-events-none fixed top-[4.5rem] right-3 z-50 flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs shadow-sm md:top-3 md:right-6">
      <Loader2 className="text-primary size-3.5 animate-spin" aria-hidden />
      Loading {target.label}…
    </div>
  );
}
