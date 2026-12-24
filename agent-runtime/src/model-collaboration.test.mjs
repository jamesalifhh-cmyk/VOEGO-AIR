import test from "node:test";
import assert from "node:assert/strict";
import { createCollaborativeModelClient, modelCollaborationDefaults } from "./model-collaboration.mjs";

const primaryResponse = {
  text: "A resposta principal.",
  model: "primary-test",
  content: [{ type: "text", text: "A resposta principal." }],
  usage: { input_tokens: 10, output_tokens: 5 },
};

test("review is disabled by default and makes no secondary call", async () => {
  let reviewerCalls = 0;
  const client = createCollaborativeModelClient({
    primaryClient: { createMessage: async () => primaryResponse },
    reviewerClient: { createMessage: async () => { reviewerCalls += 1; return { text: "OK" }; } },
  });
  const result = await client.createMessage({ messages: [{ role: "user", content: "Analise isto." }] });
  assert.equal(result.text, primaryResponse.text);
  assert.equal(reviewerCalls, 0);
  assert.equal(modelCollaborationDefaults.enabled, false);
});

test("one reviewer receives only bounded user text and primary text, never tools", async () => {
  let reviewerRequest;
  const client = createCollaborativeModelClient({
    enabled: true,
    primaryClient: { createMessage: async () => primaryResponse },
    reviewerClient: { createMessage: async (request) => {
      reviewerRequest = request;
      return { text: "A resposta está consistente.", model: "reviewer-test", usage: { input_tokens: 12, output_tokens: 6 } };
    } },
  });
  const result = await client.createMessage({
    system: "Não deve ser encaminhado.",
    tools: [{ name: "dangerous_tool", description: "No reviewer access", input_schema: { type: "object" } }],
    messages: [
      { role: "user", content: "Confira os cálculos." },
      { role: "assistant", content: [{ type: "tool_use", id: "secret-call", name: "private_tool", input: { secret: "never-forward" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "secret-call", content: "private result" }, { type: "text", text: "Contexto adicional." }] },
    ],
  });
  assert.equal(result.review.status, "completed");
  assert.deepEqual(result.usage, { input_tokens: 22, output_tokens: 11 });
  assert.match(result.text, /Revisão independente/);
  assert.equal(reviewerRequest.tools, undefined);
  assert.equal(reviewerRequest.system.includes("Não deve ser encaminhado"), false);
  assert.match(reviewerRequest.messages[0].content, /Confira os cálculos/);
  assert.match(reviewerRequest.messages[0].content, /Contexto adicional/);
  assert.match(reviewerRequest.messages[0].content, /A resposta principal/);
  assert.doesNotMatch(reviewerRequest.messages[0].content, /private_tool|never-forward|private result/);
});

test("does not invoke reviewer for primary tool calls", async () => {
  let reviewerCalls = 0;
  const response = { ...primaryResponse, content: [{ type: "tool_use", id: "c1", name: "lookup", input: {} }] };
  const client = createCollaborativeModelClient({
    enabled: true,
    primaryClient: { createMessage: async () => response },
    reviewerClient: { createMessage: async () => { reviewerCalls += 1; return { text: "review" }; } },
  });
  const result = await client.createMessage({ messages: [{ role: "user", content: "Pesquise." }] });
  assert.equal(result, response);
  assert.equal(reviewerCalls, 0);
});

test("preserves primary answer if reviewer fails", async () => {
  const client = createCollaborativeModelClient({
    enabled: true,
    primaryClient: { createMessage: async () => primaryResponse },
    reviewerClient: { createMessage: async () => { throw new Error("private provider details"); } },
  });
  const result = await client.createMessage({ messages: [{ role: "user", content: "Analise." }] });
  assert.equal(result.text, primaryResponse.text);
  assert.equal(result.review.status, "failed");
  assert.doesNotMatch(JSON.stringify(result), /private provider details/);
});

test("requires a reviewer only when enabled and enforces review size bounds", () => {
  const primaryClient = { createMessage: async () => primaryResponse };
  assert.throws(() => createCollaborativeModelClient({ primaryClient, enabled: true }), /reviewer model client is required/);
  assert.throws(() => createCollaborativeModelClient({ primaryClient, maxReviewCharacters: 4001 }), /between 256 and 4000/);
});

test("limits reviewer output to 4000 characters", async () => {
  const client = createCollaborativeModelClient({
    enabled: true,
    primaryClient: { createMessage: async () => primaryResponse },
    reviewerClient: { createMessage: async () => ({ text: "R".repeat(6000) }) },
  });
  const result = await client.createMessage({ messages: [{ role: "user", content: "Revise." }] });
  assert.equal(result.text.length, primaryResponse.text.length + "\n\nRevisão independente (consultiva; nenhuma ação executada):\n".length + 4000);
});
