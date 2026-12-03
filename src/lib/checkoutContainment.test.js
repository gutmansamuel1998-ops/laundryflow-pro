import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CHECKOUT_AVAILABLE } from "../components/premium/checkoutAvailability.js";

// Static checks that the Phase 3A checkout containment stays in place. They read source text only.
const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(here, rel), "utf8");
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("the UI flag reports purchases as unavailable", () => {
  assert.equal(CHECKOUT_AVAILABLE, false);
});

test("createCheckout refuses every request before it reads the body, the origin or any payment credential", () => {
  const src = code(read("../../base44/functions/createCheckout/entry.ts"));
  // Checkout is disabled outright, not behind a flag: no switch exists that could turn it back on.
  assert.doesNotMatch(src, /CHECKOUT_TEMPORARILY_DISABLED|CHECKOUT_ENABLED/);
  // The handler takes no request argument at all, so nothing a caller sends can reach a price,
  // an origin or a payment credential.
  assert.match(src, /Deno\.serve\(async \(\) =>/);
  for (const forbidden of [
    "req.json()",
    "req.headers",
    "Deno.env.get",
    "wixapis.com",
    "createCheckout(",
    "has_premium",
  ]) {
    assert.ok(!src.includes(forbidden), `${forbidden} must not appear`);
  }
  // The refusal is the only response this function can produce.
  assert.equal(src.match(/Response\.json/g).length, 1);
  assert.match(src, /error: "checkout_unavailable"/);
  assert.match(src, /status: 503/);
});

test("both purchase entry points are hidden and their handlers are inert while disabled", () => {
  for (const file of ["../pages/Premium.jsx", "../components/premium/PremiumCheckout.jsx"]) {
    const src = code(read(file));
    assert.match(src, /if \(!CHECKOUT_AVAILABLE\) return;/, `${file} handler guard`);
    assert.match(src, /CHECKOUT_AVAILABLE &&/, `${file} buttons gated`);
  }
});

test("the webhook and the restore-access check are not modified by the containment", () => {
  const webhook = code(read("../../base44/functions/wixPaymentsWebhook/entry.ts"));
  assert.doesNotMatch(webhook, /CHECKOUT_TEMPORARILY_DISABLED/);
  const restore = code(read("../components/home/RestorePremiumSection.jsx"));
  assert.doesNotMatch(restore, /CHECKOUT_AVAILABLE/);
});