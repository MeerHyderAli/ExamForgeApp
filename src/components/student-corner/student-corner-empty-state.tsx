import type { ReactNode } from "react";
import { FolderOpen, SearchX } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";

/** Empty (not error) states — three distinct copies per brief §16. */
export function StudentCornerEmptyState({
  variant,
  message,
  action,
}: {
  variant: "none" | "no-match" | "category";
  message?: string;
  action?: ReactNode;
}) {
  const Icon = variant === "no-match" ? SearchX : FolderOpen;
  const title =
    variant === "none" ? "No resources available yet" : variant === "no-match" ? "No matching resources" : (message ?? "Nothing here yet");
  const description =
    variant === "none"
      ? "Resources for your semester will appear here when they are added."
      : variant === "no-match"
        ? "Try changing your search or filters."
        : "Try another category or clear the filters.";
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span className="bg-muted flex size-12 items-center justify-center rounded-full">
          <Icon className="text-muted-foreground size-6" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h2 className="font-medium">{title}</h2>
          <p className="text-muted-foreground text-sm">{description}</p>
        </div>
        {action}
      </CardContent>
    </Card>
  );
}
