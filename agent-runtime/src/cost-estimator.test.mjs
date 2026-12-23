import test from "node:test";
import assert from "node:assert/strict";
import { estimateModelCost } from "./cost-estimator.mjs";

test("estimates USD cost from explicit per-million token rates", () => {
  const result = estimateModelCost({
    model: "claude-sonnet",
    usage: { input_tokens: 1_000_000, output_tokens: 100_000 },
    pricing: { input_tokens: 3, output_tokens: 15 },
  });
  assert.equal(result.status, "estimated");
  assert.equal(result.model, "claude-sonnet");
  assert.equal(result.totalUsd, 4.5);
  assert.equal(result.breakdown.input_tokens.costUsd, 3);
  assert.equal(result.breakdown.output_tokens.costUsd, 1.5);
  assert.equal(result.pricingSource, "operator_configuration");
});

test("requires explicit rates for every non-zero usage category", () => {
  const result = estimateModelCost({
    usage: { input_tokens: 100, cache_read_input_tokens: 500 },
    pricing: { input_tokens: 1 },
  });
  assert.deepEqual(result, {
    status: "unavailable",
    currency: "USD",
    reason: "missing_rate",
    missingField: "cache_read_input_tokens",
  });
});

test("does not require a rate for an unused token category", () => {
  const result = estimateModelCost({
    usage: { input_tokens: 0, output_tokens: 1_000_000 },
    pricing: { output_tokens: 2 },
  });
  assert.equal(result.totalUsd, 2);
  assert.deepEqual(Object.keys(result.breakdown), ["input_tokens", "output_tokens"]);
});

test("rejects malformed usage, rates and unexpected pricing fields", () => {
  assert.throws(() => estimateModelCost({ usage: null, pricing: {} }), /Token usage/);
  assert.throws(() => estimateModelCost({ usage: { input_tokens: -1 }, pricing: { input_tokens: 1 } }), /non-negative/);
  assert.throws(() => estimateModelCost({ usage: { input_tokens: 1.5 }, pricing: { input_tokens: 1 } }), /safe integer/);
  assert.throws(() => estimateModelCost({ usage: { input_tokens: 1 }, pricing: { input_tokens: -1 } }), /between 0/);
  assert.throws(() => estimateModelCost({ usage: { input_tokens: 1 }, pricing: { input_tokens: 1, secret: 2 } }), /unsupported/);
});

test("ignores unrecognized usage metadata and unsafe model labels", () => {
  const result = estimateModelCost({
    model: "[unsafe](https://example.invalid)",
    usage: { input_tokens: 1_000_000, api_key: "secret" },
    pricing: { input_tokens: 1 },
  });
  assert.equal(result.totalUsd, 1);
  assert.equal("model" in result, false);
  assert.equal(JSON.stringify(result).includes("secret"), false);
});

test("zero token usage yields a zero estimate without inventing pricing", () => {
  const result = estimateModelCost({ usage: { input_tokens: 0 }, pricing: {} });
  assert.equal(result.status, "estimated");
  assert.equal(result.totalUsd, 0);
});
