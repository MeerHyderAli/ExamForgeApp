import { z } from "zod";

import { BILLING_INTERVALS } from "@/types/billing";

export const billingIntervalSchema = z.enum(BILLING_INTERVALS);

export const createCheckoutSchema = z.object({
  billingInterval: billingIntervalSchema,
}).strict();

export const verifyCheckoutSchema = z.object({
  checkoutSessionId: z.string().uuid(),
  razorpay_payment_id: z.string().regex(/^pay_[A-Za-z0-9]+$/).max(255),
  razorpay_subscription_id: z.string().regex(/^sub_[A-Za-z0-9]+$/).max(255),
  razorpay_signature: z.string().regex(/^[0-9a-fA-F]{64}$/),
}).strict();
