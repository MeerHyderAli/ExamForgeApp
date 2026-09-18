import { UpgradeCta } from "./upgrade-cta";

/**
 * Backwards-compatible semantic wrapper for a feature that is genuinely Plus
 * only. Access remains enforced by the server/database; this is only the
 * contextual explanation and path to the plans page.
 */
export function LockedFeatureCta({
  title,
  description,
  compact = false,
}: {
  title: string;
  description: string;
  compact?: boolean;
}) {
  return <UpgradeCta title={title} description={description} compact={compact} locked />;
}
