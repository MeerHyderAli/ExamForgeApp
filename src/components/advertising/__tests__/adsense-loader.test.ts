import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ADSENSE_SCRIPT_ID,
  adSenseScriptUrl,
  ensureAdSenseScript,
  requestAdSenseSlot,
  resetAdSenseLoaderForTests,
  type AdSenseScriptDocument,
  type AdSenseScriptElement,
} from "@/components/advertising/providers/adsense-loader";

const provider = { kind: "adsense" as const, clientId: "ca-pub-1234567890123456", personalization: "non_personalized" as const };

function fakeDocument() {
  const scripts: AdSenseScriptElement[] = [];
  let removed = 0;
  const documentRef: AdSenseScriptDocument = {
    getElementById: (id) => scripts.find((script) => script.id === id) ?? null,
    createElement: () => {
      const script: AdSenseScriptElement = { id: "", src: "", async: false, crossOrigin: null, onload: null, onerror: null };
      script.remove = () => {
        removed++;
        // Model DOM removal so a retry cannot mistake a failed tag for a live one.
        script.id = `removed-${removed}`;
      };
      return script;
    },
    head: { appendChild: (script) => { scripts.push(script); } },
  };
  return { documentRef, scripts, removed: () => removed };
}

describe("AdSense loader boundary", () => {
  it("uses the documented async URL and inserts at most one provider script", async () => {
    resetAdSenseLoaderForTests();
    const fake = fakeDocument();
    const first = ensureAdSenseScript(fake.documentRef, provider);
    assert.equal(fake.scripts.length, 1);
    assert.equal(fake.scripts[0]?.id, ADSENSE_SCRIPT_ID);
    assert.equal(fake.scripts[0]?.async, true);
    assert.equal(fake.scripts[0]?.crossOrigin, "anonymous");
    assert.equal(fake.scripts[0]?.src, adSenseScriptUrl(provider.clientId));
    const second = ensureAdSenseScript(fake.documentRef, provider);
    assert.equal(first, second, "concurrent slots share one lazy load");
    fake.scripts[0]?.onload?.();
    await first;
    await ensureAdSenseScript(fake.documentRef, provider);
    assert.equal(fake.scripts.length, 1);
  });

  it("removes a failed optional script, permits retry, and contains provider queue exceptions", async () => {
    resetAdSenseLoaderForTests();
    const fake = fakeDocument();
    const failed = ensureAdSenseScript(fake.documentRef, provider);
    fake.scripts[0]?.onerror?.();
    await assert.rejects(failed);
    await Promise.resolve();
    assert.equal(fake.removed(), 1);
    const retry = ensureAdSenseScript(fake.documentRef, provider);
    assert.equal(fake.scripts.length, 2);
    fake.scripts[1]?.onload?.();
    await retry;

    const queue: unknown[] = [];
    assert.equal(requestAdSenseSlot({ adsbygoogle: queue }), true);
    assert.equal(queue.length, 1);
    assert.equal(requestAdSenseSlot({ get adsbygoogle(): unknown[] { throw new Error("blocked"); } }), false);
  });
});
