"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";

const STORAGE_KEY = "examforge-theme";

/**
 * Light/dark toggle. Preference is stored in localStorage and applied by the
 * inline script in the root layout before paint (no flash). Falls back to the
 * OS preference when nothing is stored.
 */
export function ThemeToggle({ className }: { className?: string }) {
  // Subscribe to the <html> class the boot script applied — no effect-driven setState.
  const dark = useSyncExternalStore(subscribe, () => document.documentElement.classList.contains("dark"), () => false);

  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      /* storage unavailable — theme still applies for this page */
    }
  };

  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <Button type="button" variant="ghost" size="icon" onClick={toggle} aria-label={label} title={label} className={className} aria-pressed={dark}>
      <Sun className="hidden dark:block" aria-hidden="true" />
      <Moon className="block dark:hidden" aria-hidden="true" />
    </Button>
  );
}

function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => obs.disconnect();
}

/** Inline boot script — runs before hydration so the correct theme paints first. */
export const THEME_BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");var d=t?t==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark");}catch(e){}})();`;
