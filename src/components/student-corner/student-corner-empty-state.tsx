import type { ReactNode } from "react";
import { FolderOpen, SearchX } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";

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
  return <EmptyState icon={Icon} title={title} description={description} action={action} tone={variant === "none" ? "primary" : "muted"} />;
}
