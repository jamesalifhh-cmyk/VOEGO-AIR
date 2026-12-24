import test from "node:test";
import assert from "node:assert/strict";
import { createOpenAIClient } from "./openai.mjs";
import { createModelClient, supportedModelProviders } from "./model-provider.mjs";

function mockResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "req_test_123" },
    json: async () => payload,
  };
}

test("normalizes OpenAI text responses and usage into the shared Agent contract", async () => {
  let request;
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return mockResponse({ model: "test-openai", choices: [{ finish_reason: "stop", message: { role: "assistant", content: "Resposta segura." } }], usage: { prompt_tokens: 12, completion_tokens: 7 } });
    },
  });
  const result = await client.createMessage({ system: "Instruções.", messages: [{ role: "user", content: "Olá." }] });
  assert.equal(request.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(request.options.headers.authorization, "Bearer test-key");
  assert.deepEqual(request.body.messages, [{ role: "system", content: "Instruções." }, { role: "user", content: "Olá." }]);
  assert.equal(result.text, "Resposta segura.");
  assert.equal(result.model, "test-openai");
  assert.deepEqual(result.usage, { input_tokens: 12, output_tokens: 7 });
  assert.equal(result.stopReason, "stop");
});

test("translates Agent tools and tool results between the shared contract and OpenAI format", async () => {
  let request;
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async (_url, options) => {
      request = JSON.parse(options.body);
      return mockResponse({ model: "test-openai", choices: [{ finish_reason: "tool_calls", message: { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "lookup", arguments: "{\"query\":\"Paris\"}" } }] } }] });
    },
  });
  const result = await client.createMessage({
    messages: [
      { role: "assistant", content: [{ type: "tool_use", id: "call_prev", name: "lookup", input: { query: "Paris" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call_prev", content: "{\"ok\":true}" }] },
    ],
    tools: [{ name: "lookup", description: "Look up", input_schema: { type: "object", properties: { query: { type: "string" } }, additionalProperties: false } }],
  });
  assert.deepEqual(request.messages, [
    { role: "assistant", content: null, tool_calls: [{ id: "call_prev", type: "function", function: { name: "lookup", arguments: "{\"query\":\"Paris\"}" } }] },
    { role: "tool", tool_call_id: "call_prev", content: "{\"ok\":true}" },
  ]);
  assert.equal(request.tools[0].function.name, "lookup");
  assert.deepEqual(result.content, [{ type: "tool_use", id: "call_1", name: "lookup", input: { query: "Paris" } }]);
  assert.equal(result.stopReason, "tool_use");
});

test("does not expose upstream error bodies in OpenAI error messages", async () => {
  const client = createOpenAIClient({
    apiKey: "test-secret",
    allowPaidCalls: true,
    fetchImpl: async () => mockResponse({ error: { message: "echoed test-secret" } }, 429),
  });
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: "test" }] }), (error) => {
    assert.match(error.message, /HTTP 429/);
    assert.doesNotMatch(error.message, /echoed test-secret|test-secret/);
    return true;
  });
});

test("paid calls remain disabled unless explicitly enabled", async () => {
  let called = false;
  const client = createOpenAIClient({ apiKey: "test-key", fetchImpl: async () => { called = true; } });
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: "test" }] }), /Paid model calls are disabled/);
  assert.equal(called, false);
});

test("provider factory defaults to Anthropic and supports explicit OpenAI selection", () => {
  assert.deepEqual(supportedModelProviders, ["anthropic", "openai"]);
  const anthropic = createModelClient({ environment: { VOEGO_AGENT_PROVIDER: "anthropic" } });
  const openai = createModelClient({ environment: { VOEGO_AGENT_PROVIDER: "openai" } });
  assert.equal(typeof anthropic.createMessage, "function");
  assert.equal(typeof openai.createMessage, "function");
  assert.throws(() => createModelClient({ environment: { VOEGO_AGENT_PROVIDER: "gemini" } }), /must be anthropic or openai/);
});


test("rejects malformed tool arguments returned by OpenAI", async () => {
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => mockResponse({
      model: "test-openai",
      choices: [{ finish_reason: "tool_calls", message: { role: "assistant", content: null, tool_calls: [
        { id: "call_bad", type: "function", function: { name: "lookup", arguments: "{invalid-json" } },
      ] } }],
    }),
  });
  await assert.rejects(
    client.createMessage({ messages: [{ role: "user", content: "test" }] }),
    /malformed tool arguments/,
  );
});

test("rejects unsupported content blocks before contacting OpenAI", async () => {
  let called = false;
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => { called = true; return mockResponse({}); },
  });
  await assert.rejects(
    client.createMessage({ messages: [{ role: "user", content: [{ type: "image", source: {} }] }] }),
    /Unsupported user content block/,
  );
  assert.equal(called, false);
});
