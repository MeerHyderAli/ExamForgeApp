import type { AdSlot } from "@/lib/advertising/types";

/** Non-network development aid. It is rejected by configuration in production. */
export function TestAdProviderSlot({ slot }: { slot: AdSlot }) {
  return (
    <aside
      aria-label="Advertisement preview"
      data-ad-placement={slot.placement}
      data-ad-provider="test"
      className={`${slot.minHeightClass} border-muted-foreground/30 bg-muted/35 flex w-full items-center justify-center overflow-hidden rounded-xl border border-dashed px-4 py-5 text-center`}
    >
      <p className="text-muted-foreground text-xs">Development advertising preview · no network request</p>
    </aside>
  );
}
