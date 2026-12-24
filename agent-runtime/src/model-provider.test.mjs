import test from "node:test";
import assert from "node:assert/strict";
import { createModelClient, supportedModelProviders } from "./model-provider.mjs";

test("selects Anthropic by default and OpenAI only when explicitly configured", () => {
  assert.deepEqual(supportedModelProviders, ["anthropic", "openai"]);
  assert.equal(typeof createModelClient({ environment: {} }).createMessage, "function");
  assert.equal(typeof createModelClient({ environment: { VOEGO_AGENT_PROVIDER: "openai" } }).createMessage, "function");
  assert.throws(() => createModelClient({ environment: { VOEGO_AGENT_PROVIDER: "gemini" } }), /must be anthropic or openai/);
});
