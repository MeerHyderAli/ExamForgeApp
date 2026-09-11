"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";

import { cn } from "@/lib/utils";

import { APP_NAV_LINKS } from "./nav-links";

/**
 * Quick page search (⌘/Ctrl+K). Client-only jump list over the navigation —
 * no data queries. Accessible combobox: arrow keys, Enter, Escape.
 */
export function HeaderSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const matches = APP_NAV_LINKS.filter((l) => l.label.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 7);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
        className="text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 bg-card/60 hidden h-9 items-center gap-2 rounded-lg border px-3 text-sm outline-none focus-visible:ring-[3px] sm:flex"
        aria-label="Search pages"
      >
        <Search className="size-4" aria-hidden="true" />
        <span className="hidden lg:inline">Search…</span>
        <kbd className="bg-muted text-muted-foreground hidden rounded px-1.5 py-0.5 font-mono text-[10px] lg:inline">⌘K</kbd>
      </button>
      <button type="button" onClick={() => { setOpen(true); requestAnimationFrame(() => inputRef.current?.focus()); }} className="text-muted-foreground hover:bg-accent focus-visible:ring-ring/50 flex size-10 items-center justify-center rounded-lg outline-none focus-visible:ring-[3px] sm:hidden" aria-label="Search pages">
        <Search className="size-[18px]" aria-hidden="true" />
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" aria-hidden="true" onClick={() => setOpen(false)} />
          <div role="dialog" aria-label="Search pages" className="bg-popover elevation-3 fade-in fixed inset-x-3 top-20 z-50 mx-auto max-w-lg overflow-hidden rounded-2xl border sm:top-24">
            <div className="flex items-center gap-2 border-b px-3">
              <Search className="text-muted-foreground size-4" aria-hidden="true" />
              <input
                ref={inputRef}
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
                aria-label="Search pages"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setActive(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setOpen(false);
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActive((a) => Math.min(matches.length - 1, a + 1));
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive((a) => Math.max(0, a - 1));
                  }
                  if (e.key === "Enter" && matches[active]) go(matches[active].href);
                }}
                placeholder="Jump to a page…"
                className="placeholder:text-muted-foreground h-12 w-full bg-transparent text-sm outline-none"
              />
              <kbd className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd>
            </div>
            <ul id={listId} role="listbox" className="max-h-80 overflow-y-auto p-1.5">
              {matches.length === 0 ? (
                <li className="text-muted-foreground px-3 py-6 text-center text-sm">No pages match “{q}”.</li>
              ) : (
                matches.map((m, i) => (
                  <li key={m.href} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                    <button type="button" onMouseEnter={() => setActive(i)} onClick={() => go(m.href)} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm", i === active ? "bg-accent text-accent-foreground" : "text-foreground")}>
                      <m.icon className="text-muted-foreground size-4" aria-hidden="true" />
                      {m.label}
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        </>
      ) : null}
    </div>
  );
}
