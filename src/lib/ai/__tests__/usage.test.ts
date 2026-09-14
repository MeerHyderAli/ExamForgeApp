import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getAiConfig } from "@/lib/ai/config";
import { checkAiUsage } from "@/lib/ai/usage";

describe("AI usage lookup performance boundary", () => {
  it("starts the entitlement RPC while the usage count is still in flight", async () => {
    let resolveCount!: (value: { count: number; error: null }) => void;
    const countResult = new Promise<{ count: number; error: null }>((resolve) => { resolveCount = resolve; });
    let entitlementRpcCalls = 0;
    const db = {
      from(table: string) {
        assert.equal(table, "ai_usage");
        return {
          select() {
            return {
              eq() { return this; },
              gte() { return countResult; },
            };
          },
        };
      },
      async rpc(name: string) {
        assert.equal(name, "get_my_entitlement_state");
        entitlementRpcCalls++;
        return {
          data: [{ subscription_plan: null, subscription_status: null, subscription_starts_at: null, subscription_ends_at: null }],
          error: null,
        };
      },
    };

    const pending = checkAiUsage(db as never, "11111111-1111-4111-8111-111111111111", "answer", getAiConfig({ AI_PROVIDER: "mock", AI_MAX_ANSWERS_PER_DAY: "50" }));
    // If these reads were sequential, the RPC would still be at zero until the
    // unresolved count completed. Both remain server-side and fail-closed.
    assert.equal(entitlementRpcCalls, 1);
    resolveCount({ count: 3, error: null });
    const usage = await pending;
    assert.equal(usage.used, 3);
    assert.equal(usage.remaining, 47);
  });
});
