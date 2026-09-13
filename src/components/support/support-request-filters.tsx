"use client";

import { useId, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterX } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SUPPORT_REQUEST_PRIORITIES, SUPPORT_REQUEST_PRIORITY_LABELS, SUPPORT_REQUEST_STATUSES, SUPPORT_REQUEST_STATUS_LABELS, SUPPORT_REQUEST_TYPES, SUPPORT_REQUEST_TYPE_LABELS } from "@/types";

/** URL-backed filters keep support lists shareable and avoid client-side data copies. */
export function SupportRequestFilters({
  initial,
  admin = false,
}: {
  initial: { type?: string; status?: string; priority?: string };
  admin?: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const [type, setType] = useState(initial.type ?? "");
  const [status, setStatus] = useState(initial.status ?? "");
  const [priority, setPriority] = useState(initial.priority ?? "");
  const [pending, startTransition] = useTransition();

  const apply = (next: { type?: string; status?: string; priority?: string }) => {
    const params = new URLSearchParams(current.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname));
  };

  const reset = () => {
    setType("");
    setStatus("");
    setPriority("");
    apply({ type: "", status: "", priority: "" });
  };

  const changed = Boolean(type || status || (admin && priority));
  return (
    <fieldset aria-busy={pending || undefined} className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
      <legend className="sr-only">Filter requests</legend>
      <div className="space-y-1.5"><Label htmlFor={`${id}-type`}>Request type</Label><NativeSelect id={`${id}-type`} value={type} onChange={(value) => { setType(value); apply({ type: value, status, priority }); }} options={SUPPORT_REQUEST_TYPES.map((value) => ({ value, label: SUPPORT_REQUEST_TYPE_LABELS[value] }))} placeholder="All types" allowEmpty disabled={pending} /></div>
      <div className="space-y-1.5"><Label htmlFor={`${id}-status`}>Status</Label><NativeSelect id={`${id}-status`} value={status} onChange={(value) => { setStatus(value); apply({ type, status: value, priority }); }} options={SUPPORT_REQUEST_STATUSES.map((value) => ({ value, label: SUPPORT_REQUEST_STATUS_LABELS[value] }))} placeholder="All statuses" allowEmpty disabled={pending} /></div>
      {admin ? <div className="space-y-1.5"><Label htmlFor={`${id}-priority`}>Priority</Label><NativeSelect id={`${id}-priority`} value={priority} onChange={(value) => { setPriority(value); apply({ type, status, priority: value }); }} options={SUPPORT_REQUEST_PRIORITIES.map((value) => ({ value, label: SUPPORT_REQUEST_PRIORITY_LABELS[value] }))} placeholder="All priorities" allowEmpty disabled={pending} /></div> : null}
      <div className="flex items-end"><Button type="button" variant="outline" size="sm" disabled={pending || !changed} onClick={reset}><FilterX aria-hidden /> Clear filters</Button></div>
    </fieldset>
  );
}
