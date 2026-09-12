"use client";

import { useRef, useState, useTransition } from "react";
import { Bookmark, BookmarkCheck, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toggleSavedAnswerAction } from "@/features/answers/actions";

/**
 * Optimistic save/unsave. Flips immediately, reverts on failure, and
 * ignores clicks while a request is in flight. Text label always
 * accompanies the icon ("Saved" / "Save Answer").
 */
export function SaveAnswerButton({
  answerId,
  initialSaved,
  size = "default",
  onError,
  onChange,
}: {
  answerId: string;
  initialSaved: boolean;
  size?: "sm" | "default";
  onError?: (message: string) => void;
  onChange?: (saved: boolean) => void;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);

  const toggle = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const next = !saved;
    setSaved(next); // optimistic
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof toggleSavedAnswerAction>>;
      try {
        r = await toggleSavedAnswerAction({ generatedAnswerId: answerId, saved: next });
      } catch {
        r = { ok: false, message: "We couldn't update the saved status. Please try again." };
      }
      inFlight.current = false;
      if (r.ok) {
        setSaved(r.saved);
        onChange?.(r.saved);
      } else {
        setSaved(!next); // revert
        onError?.(r.message);
      }
    });
  };

  return (
    <Button
      type="button"
      variant={saved ? "secondary" : "outline"}
      size={size}
      onClick={toggle}
      disabled={pending}
      aria-pressed={saved}
      aria-label={saved ? "Saved. Remove from saved answers" : "Save answer"}
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : saved ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
      {saved ? "Saved" : "Save Answer"}
    </Button>
  );
}
