import test from "node:test";
import assert from "node:assert/strict";
import { createOpenAIClient, openAIDefaults } from "./openai.mjs";
import { runAgentLoop } from "./agent-loop.mjs";

function mockResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "req_test_123" },
    json: async () => payload,
  };
}

test("uses Responses API and normalizes text responses and token usage", async () => {
  let request;
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return mockResponse({
        id: "resp_test",
        status: "completed",
        model: "test-openai",
        output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Resposta segura." }] }],
        output_text: "Resposta segura.",
        usage: { input_tokens: 12, output_tokens: 7 },
      });
    },
  });
  const result = await client.createMessage({ system: "Instruções.", messages: [{ role: "user", content: "Olá." }] });
  assert.equal(request.url, "https://api.openai.com/v1/responses");
  assert.equal(request.options.headers.authorization, "Bearer test-key");
  assert.equal(request.body.instructions, "Instruções.");
  assert.deepEqual(request.body.input, [{ role: "user", content: "Olá." }]);
  assert.equal(request.body.max_output_tokens, 2048);
  assert.equal(request.body.store, false);
  assert.equal(result.text, "Resposta segura.");
  assert.equal(result.model, "test-openai");
  assert.deepEqual(result.usage, { input_tokens: 12, output_tokens: 7 });
  assert.equal(result.stopReason, "completed");
  assert.equal(openAIDefaults.model, "gpt-6.2-sol");
});

test("translates Agent tool calls and tool outputs into Responses API items", async () => {
  let request;
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async (_url, options) => {
      request = JSON.parse(options.body);
      return mockResponse({
        model: "test-openai",
        status: "completed",
        output: [{ type: "function_call", call_id: "call_1", name: "lookup", arguments: "{\"query\":\"Paris\"}" }],
      });
    },
  });
  const result = await client.createMessage({
    messages: [
      { role: "assistant", content: [{ type: "tool_use", id: "call_prev", name: "lookup", input: { query: "Paris" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call_prev", content: "{\"ok\":true}" }] },
    ],
    tools: [{ name: "lookup", description: "Look up", input_schema: { type: "object", properties: { query: { type: "string" } }, additionalProperties: false } }],
  });
  assert.deepEqual(request.input, [
    { type: "function_call", call_id: "call_prev", name: "lookup", arguments: "{\"query\":\"Paris\"}" },
    { type: "function_call_output", call_id: "call_prev", output: "{\"ok\":true}" },
  ]);
  assert.deepEqual(request.tools[0], {
    type: "function",
    name: "lookup",
    description: "Look up",
    parameters: { type: "object", properties: { query: { type: "string" } }, additionalProperties: false },
  });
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

test("rejects malformed function arguments returned by OpenAI", async () => {
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => mockResponse({
      model: "test-openai",
      output: [{ type: "function_call", call_id: "call_bad", name: "lookup", arguments: "{invalid-json" }],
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


test("preserves refusal text returned by the Responses API", async () => {
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => mockResponse({
      model: "test-openai",
      status: "completed",
      output: [{ type: "message", role: "assistant", content: [{ type: "refusal", refusal: "Não posso ajudar com essa solicitação." }] }],
    }),
  });
  const result = await client.createMessage({ messages: [{ role: "user", content: "test" }] });
  assert.equal(result.text, "Não posso ajudar com essa solicitação.");
});


test("preserves opaque reasoning items across Responses API tool turns", async () => {
  const reasoning = {
    type: "reasoning",
    id: "rs_test",
    summary: [],
    encrypted_content: "opaque-provider-state",
  };
  const functionCall = {
    type: "function_call",
    id: "fc_test",
    call_id: "call_test",
    name: "lookup",
    arguments: "{}",
  };
  let requestCount = 0;
  let secondInput;
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async (_url, options) => {
      requestCount += 1;
      const body = JSON.parse(options.body);
      if (requestCount === 1) {
        return mockResponse({ model: "gpt-6.2-sol", status: "completed", output: [reasoning, functionCall] });
      }
      secondInput = body.input;
      return mockResponse({
        model: "gpt-6.2-sol",
        status: "completed",
        output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Pesquisa concluída." }] }],
      });
    },
  });
  const result = await runAgentLoop({
    client,
    toolRegistry: {
      listTools: () => [{ name: "lookup", description: "Lookup", input_schema: { type: "object", properties: {}, additionalProperties: false } }],
      execute: async () => ({ data: { ok: true } }),
    },
    system: "Use ferramentas com segurança.",
    task: "Faça uma pesquisa.",
  });
  assert.equal(result.status, "completed");
  assert.equal(requestCount, 2);
  assert.deepEqual(secondInput, [
    { role: "user", content: "Faça uma pesquisa." },
    reasoning,
    functionCall,
    { type: "function_call_output", call_id: "call_test", output: '{"ok":true}' },
  ]);
});


test("counts preserved provider state against the bounded request input budget", async () => {
  let called = false;
  const client = createOpenAIClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => { called = true; return mockResponse({ output: [] }); },
  });
  await assert.rejects(
    client.createMessage({
      messages: [
        { role: "assistant", content: [{ type: "text", text: "ignored when provider state is present" }], providerState: [{ type: "reasoning", encrypted_content: "x".repeat(20_001) }] },
        { role: "user", content: "continue" },
      ],
    }),
    /limited to 20000 characters/,
  );
  assert.equal(called, false);
});
