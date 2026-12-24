import test from "node:test";
import assert from "node:assert/strict";
import { createAnthropicClient, anthropicDefaults } from "./anthropic.mjs";

test("keeps paid model calls disabled by default", async () => {
  const client = createAnthropicClient({ apiKey: "test-key", fetchImpl: async () => { throw new Error("network must not run"); } });
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: "hello" }] }), /Paid model calls are disabled/);
});

test("requires an API key after paid calls are explicitly enabled", async () => {
  const client = createAnthropicClient({ allowPaidCalls: true, apiKey: "", fetchImpl: async () => { throw new Error("network must not run"); } });
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: "hello" }] }), /ANTHROPIC_API_KEY is not configured/);
});

test("sends bounded Messages API request and returns text plus usage", async () => {
  let captured;
  const client = createAnthropicClient({
    apiKey: "secret-test-value",
    model: "claude-sonnet-5-6",
    maxOutputTokens: 1000,
    allowPaidCalls: true,
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({
        model: "claude-sonnet-5-6",
        content: [{ type: "text", text: "Plano concluído." }],
        usage: { input_tokens: 12, output_tokens: 7 },
        stop_reason: "end_turn",
      }) };
    },
  });
  const result = await client.createMessage({
    system: "Responda em português.",
    messages: [{ role: "user", content: "Crie um plano." }],
  });
  assert.equal(captured.url, "https://api.anthropic.com/v1/messages");
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.init.headers["x-api-key"], "secret-test-value");
  assert.equal(captured.init.headers["anthropic-version"], "2023-06-01");
  assert.equal(JSON.parse(captured.init.body).max_tokens, 1000);
  assert.equal(result.text, "Plano concluído.");
  assert.equal(result.usage.output_tokens, 7);
});

test("does not include provider response body in API errors", async () => {
  const client = createAnthropicClient({
    apiKey: "secret-test-value",
    allowPaidCalls: true,
    fetchImpl: async () => ({ ok: false, status: 401, headers: { get: () => "req-safe-123" }, json: async () => ({ error: "sensitive response body" }) }),
  });
  await assert.rejects(
    client.createMessage({ messages: [{ role: "user", content: "hello" }] }),
    (error) => {
      assert.match(error.message, /HTTP 401/);
      assert.match(error.message, /req-safe-123/);
      assert.doesNotMatch(error.message, /sensitive response body|secret-test-value/);
      return true;
    },
  );
});

test("rejects output token limits outside the safe range", () => {
  assert.throws(() => createAnthropicClient({ maxOutputTokens: 9000 }), /between 1 and 8192/);
});

test("documents conservative provider defaults", () => {
  assert.equal(anthropicDefaults.model, "claude-sonnet-5-6");
  assert.equal(anthropicDefaults.maxOutputTokens, 2048);
});

test("rejects unsupported message roles and non-text content", async () => {
  const client = createAnthropicClient({ apiKey: "test-key", allowPaidCalls: true, fetchImpl: async () => { throw new Error("network must not run"); } });
  await assert.rejects(client.createMessage({ messages: [{ role: "system", content: "not allowed" }] }), /user\/assistant roles/);
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: [{ type: "image", source: {} }] }] }), /Unsupported message content block/);
});

test("rejects excessive input before contacting Anthropic", async () => {
  const client = createAnthropicClient({ apiKey: "test-key", allowPaidCalls: true, fetchImpl: async () => { throw new Error("network must not run"); } });
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: "x".repeat(20001) }] }), /limited to 20000 characters/);
});

test("rejects invalid request timeout bounds", () => {
  assert.throws(() => createAnthropicClient({ timeoutMs: 500 }), /between 1000 and 120000/);
});

test("includes system prompt characters in the input budget", async () => {
  const client = createAnthropicClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => { throw new Error("network must not run"); },
  });
  await assert.rejects(
    client.createMessage({
      system: "s".repeat(20001),
      messages: [{ role: "user", content: "hello" }],
    }),
    /Combined system and message input is limited to 20000 characters/,
  );
});

test("sends tool definitions and structured tool results to the Messages API", async () => {
  let requestBody;
  const client = createAnthropicClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async (_url, init) => {
      requestBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({
          content: [{ type: "text", text: "Repository read." }],
          model: "claude-sonnet-5-6",
          usage: { input_tokens: 20, output_tokens: 5 },
          stop_reason: "end_turn",
        }),
      };
    },
  });
  const tools = [{
    name: "github_get_repository",
    description: "Read repository metadata.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  }];
  const messages = [
    { role: "user", content: "Read the repository." },
    { role: "assistant", content: [{ type: "tool_use", id: "toolu_123", name: "github_get_repository", input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_123", content: "owner/repo" }] },
  ];
  const result = await client.createMessage({ system: "Use tools safely.", messages, tools });
  assert.deepEqual(requestBody.tools, tools);
  assert.deepEqual(requestBody.messages, messages);
  assert.equal(result.text, "Repository read.");
  assert.equal(result.stopReason, "end_turn");
});

test("rejects duplicate or malformed tool definitions before network access", async () => {
  const client = createAnthropicClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => { throw new Error("network must not run"); },
  });
  const tool = { name: "read_repo", description: "Read repository", input_schema: { type: "object" } };
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: "Read." }], tools: [tool, tool] }), /unique/);
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: "Read." }], tools: [{ ...tool, name: "Bad Name" }] }), /valid name/);
});

test("rejects unsupported structured message blocks", async () => {
  const client = createAnthropicClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => { throw new Error("network must not run"); },
  });
  await assert.rejects(
    client.createMessage({ messages: [{ role: "user", content: [{ type: "image", source: {} }] }] }),
    /Unsupported message content block/,
  );
});

test("aborts an in-flight provider request when the caller cancels", async () => {
  const controller = new AbortController();
  let fetchSignal;
  const client = createAnthropicClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    timeoutMs: 5000,
    fetchImpl: async (_url, options) => {
      fetchSignal = options.signal;
      return new Promise((_, reject) => {
        options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
      });
    },
  });
  const pending = client.createMessage({ messages: [{ role: "user", content: "cancel me" }], signal: controller.signal });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort(new Error("Caller cancelled."));
  await assert.rejects(pending, /Caller cancelled/);
  assert.equal(fetchSignal.aborted, true);
});

test("does not start a provider request when the caller signal is already aborted", async () => {
  const controller = new AbortController();
  controller.abort(new Error("Already cancelled."));
  let called = false;
  const client = createAnthropicClient({
    apiKey: "test-key",
    allowPaidCalls: true,
    fetchImpl: async () => { called = true; throw new Error("network must not run"); },
  });
  await assert.rejects(client.createMessage({ messages: [{ role: "user", content: "cancel me" }], signal: controller.signal }), /Already cancelled/);
  assert.equal(called, false);
});
