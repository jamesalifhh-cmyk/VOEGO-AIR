import test from "node:test";
import assert from "node:assert/strict";
import { createModelClient, supportedModelProviders } from "./model-provider.mjs";

test("selects Anthropic by default and OpenAI only when explicitly configured", () => {
  assert.deepEqual(supportedModelProviders, ["anthropic", "openai"]);
  assert.equal(typeof createModelClient({ environment: {} }).createMessage, "function");
  assert.equal(typeof createModelClient({ environment: { VOEGO_AGENT_PROVIDER: "openai" } }).createMessage, "function");
  assert.throws(() => createModelClient({ environment: { VOEGO_AGENT_PROVIDER: "gemini" } }), /must be anthropic or openai/);
});


test("passes the selected provider's explicit environment credential to its client", async () => {
  let authorization;
  const client = createModelClient({
    environment: {
      VOEGO_AGENT_PROVIDER: "openai",
      OPENAI_API_KEY: "environment-openai-key",
    },
    allowPaidCalls: true,
    fetchImpl: async (_url, options) => {
      authorization = options.headers.authorization;
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({
          model: "gpt-6.2-sol",
          status: "completed",
          output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }],
        }),
      };
    },
  });
  await client.createMessage({ messages: [{ role: "user", content: "test" }] });
  assert.equal(authorization, "Bearer environment-openai-key");
});
