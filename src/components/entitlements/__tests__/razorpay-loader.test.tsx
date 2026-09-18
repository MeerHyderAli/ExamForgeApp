import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  RAZORPAY_CHECKOUT_SCRIPT_ID,
  describeRazorpayCheckoutFailure,
  ensureRazorpayCheckout,
  isRazorpayTestKey,
  razorpayCheckoutScriptUrl,
  resetRazorpayLoaderForTests,
  type RazorpayScriptDocument,
  type RazorpayScriptElement,
} from "@/components/entitlements/razorpay-loader";

function fakeDocument() {
  const scripts: RazorpayScriptElement[] = [];
  let removed = 0;
  const documentRef: RazorpayScriptDocument = {
    getElementById: (id) => scripts.find((script) => script.id === id) ?? null,
    createElement: () => {
      const script: RazorpayScriptElement = { id: "", src: "", async: false, onload: null, onerror: null };
      script.remove = () => {
        removed++;
        script.id = `removed-${removed}`;
      };
      return script;
    },
    head: { appendChild: (script) => { scripts.push(script); } },
  };
  return { documentRef, scripts, removed: () => removed };
}

describe("Razorpay Checkout SDK loader", () => {
  it("shares a single public SDK request while it is loading", async () => {
    resetRazorpayLoaderForTests();
    const fake = fakeDocument();
    const browser: { Razorpay?: unknown } = {};
    const first = ensureRazorpayCheckout(fake.documentRef, browser);
    const second = ensureRazorpayCheckout(fake.documentRef, browser);
    assert.equal(first, second);
    assert.equal(fake.scripts.length, 1);
    assert.equal(fake.scripts[0]?.id, RAZORPAY_CHECKOUT_SCRIPT_ID);
    assert.equal(fake.scripts[0]?.src, razorpayCheckoutScriptUrl());
    browser.Razorpay = function Razorpay() {};
    fake.scripts[0]?.onload?.();
    assert.equal(await first, true);
  });

  it("clears a failed SDK request so the student's next click can retry", async () => {
    resetRazorpayLoaderForTests();
    const fake = fakeDocument();
    const browser: { Razorpay?: unknown } = {};
    const failed = ensureRazorpayCheckout(fake.documentRef, browser);
    fake.scripts[0]?.onerror?.();
    assert.equal(await failed, false);
    await Promise.resolve();
    assert.equal(fake.removed(), 1);

    const retry = ensureRazorpayCheckout(fake.documentRef, browser);
    assert.equal(fake.scripts.length, 2);
    browser.Razorpay = function Razorpay() {};
    fake.scripts[1]?.onload?.();
    assert.equal(await retry, true);
  });
});

describe("Razorpay in-checkout failure mapping", () => {
  it("classifies a Test Mode public key by its prefix only", () => {
    assert.equal(isRazorpayTestKey("rzp_test_abc123"), true);
    assert.equal(isRazorpayTestKey("rzp_live_abc123"), false);
  });

  it("nudges an invalid VPA toward the documented test UPI ID in Test Mode", () => {
    const message = describeRazorpayCheckoutFailure({ code: "BAD_REQUEST_ERROR", reason: "invalid_vpa" }, true);
    assert.match(message, /UPI ID/);
    assert.match(message, /Test Mode/);
    // The production UI must not hardcode the literal test VPA.
    assert.doesNotMatch(message, /success@razorpay/);
  });

  it("gives generic VPA guidance outside Test Mode", () => {
    const message = describeRazorpayCheckoutFailure({ reason: "invalid_vpa" }, false);
    assert.match(message, /valid UPI ID/);
    assert.doesNotMatch(message, /Test Mode/);
  });

  it("maps a provider SERVER_ERROR to a safe retry message that never claims success", () => {
    const message = describeRazorpayCheckoutFailure({ code: "SERVER_ERROR", reason: "NA" }, true);
    assert.match(message, /could not complete/i);
    assert.match(message, /plan has not changed/i);
  });

  it("falls back safely for unknown or missing failure details", () => {
    for (const input of [null, undefined, {}, { code: 123, reason: {} }]) {
      const message = describeRazorpayCheckoutFailure(input as never, true);
      assert.match(message, /plan has not changed/i);
    }
  });
});
