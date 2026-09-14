/** Provider-neutral commercial offer vocabulary. These map to PLUS; none is an authorization plan. */
export const BILLING_INTERVALS = ["MONTHLY", "SEMESTER", "ANNUAL"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** Safe UI/account states around a payment attempt; never entitlement input. */
export type CheckoutState = "CLAIMED" | "CREATING" | "READY" | "EXISTING" | "UNAVAILABLE";
