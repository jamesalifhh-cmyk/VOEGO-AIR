import test from "node:test";
import assert from "node:assert/strict";
import { createClaudeClient, ClaudeApiError } from "../src/anthropic-client.mjs";

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "req_test_123" },
    async json() { return body; },
  };
}

test("sends authenticated Messages API request and returns text", async () => {
  let captured;
  const client = createClaudeClient({
    apiKey: "test-secret",
    model: "claude-sonnet-5-6",
    workspaceId: "wrkspc_test",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return response({
        id: "msg_test",
        model: "claude-sonnet-5-6",
        stop_reason: "end_turn",
        content: [{ type: "text", text: "Olá, VOEGO AIR." }],
        usage: { input_tokens: 10, output_tokens: 5 },
      });
    },
  });

  const result = await client.sendMessage({ prompt: "  Olá  ", maxTokens: 100 });
  assert.equal(captured.url, "https://api.anthropic.com/v1/messages");
  assert.equal(captured.options.headers["x-api-key"], "test-secret");
  assert.equal(captured.options.headers["anthropic-version"], "2023-06-01");
  assert.equal(captured.options.headers["anthropic-workspace-id"], "wrkspc_test");
  assert.deepEqual(JSON.parse(captured.options.body).messages, [{ role: "user", content: "Olá" }]);
  assert.equal(result.text, "Olá, VOEGO AIR.");
  assert.equal(result.usage.output_tokens, 5);
});

test("requires an API key", () => {
  assert.throws(() => createClaudeClient({ apiKey: "" }), /ANTHROPIC_API_KEY/);
});

test("validates prompt and token limits before making a request", async () => {
  const client = createClaudeClient({ apiKey: "test-secret", fetchImpl: async () => response({}) });
  await assert.rejects(client.sendMessage({ prompt: " " }), /prompt/);
  await assert.rejects(client.sendMessage({ prompt: "ok", maxTokens: 0 }), /maxTokens/);
});

test("converts API errors to safe typed errors", async () => {
  const client = createClaudeClient({
    apiKey: "test-secret",
    fetchImpl: async () => response({ error: { message: "Invalid API key" } }, 401),
  });
  await assert.rejects(
    client.sendMessage({ prompt: "test" }),
    (error) => error instanceof ClaudeApiError && error.status === 401 && error.requestId === "req_test_123",
  );
});

test("does not expose credentials in error messages", async () => {
  const client = createClaudeClient({
    apiKey: "do-not-leak-this",
    fetchImpl: async () => { throw new Error("network failure"); },
  });
  await assert.rejects(client.sendMessage({ prompt: "test" }), (error) => {
    assert.equal(error.message.includes("do-not-leak-this"), false);
    return error instanceof ClaudeApiError;
  });
});


test("does not expose upstream error bodies in sanitized API errors", async () => {
  const client = createClaudeClient({
    apiKey: "secret-never-leak",
    fetchImpl: async () => response({ error: { message: "sensitive echoed payload secret-never-leak" } }, 400),
  });
  await assert.rejects(client.sendMessage({ prompt: "test" }), (error) => {
    assert.ok(error instanceof ClaudeApiError);
    assert.equal(error.status, 400);
    assert.match(error.message, /HTTP 400/);
    assert.doesNotMatch(error.message, /sensitive echoed payload|secret-never-leak/);
    return true;
  });
});
