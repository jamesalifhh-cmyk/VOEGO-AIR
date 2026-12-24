import test from "node:test";
import assert from "node:assert/strict";
import { runTask } from "./runner.mjs";

test("runTask performs one optional cross-provider review on the final answer", async () => {
  let primaryCalls = 0;
  let reviewerCalls = 0;
  const result = await runTask({
    task: "Analise a arquitetura de segurança do Agent.",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_PROVIDER: "anthropic",
      VOEGO_AGENT_ENABLE_MODEL_REVIEW: "true",
      VOEGO_AGENT_REVIEW_PROVIDER: "openai",
    },
    client: { createMessage: async () => {
      primaryCalls += 1;
      return { text: "A arquitetura exige revisão humana.", model: "primary", content: [{ type: "text", text: "A arquitetura exige revisão humana." }] };
    } },
    reviewerClient: { createMessage: async (request) => {
      reviewerCalls += 1;
      assert.equal(request.tools, undefined);
      assert.match(request.messages[0].content, /A arquitetura exige revisão humana/);
      return { text: "A conclusão está adequada.", model: "reviewer", usage: { input_tokens: 5, output_tokens: 3 } };
    } },
  });
  assert.equal(primaryCalls, 1);
  assert.equal(reviewerCalls, 1);
  assert.match(result.result, /Revisão independente/);
  assert.match(result.result, /A conclusão está adequada/);
});

test("runTask rejects same-provider review before sending a second request", async () => {
  let reviewerCalls = 0;
  await assert.rejects(runTask({
    task: "Analise a arquitetura de segurança do Agent.",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_PROVIDER: "openai",
      VOEGO_AGENT_ENABLE_MODEL_REVIEW: "true",
      VOEGO_AGENT_REVIEW_PROVIDER: "openai",
    },
    client: { createMessage: async () => ({ text: "Resposta.", content: [{ type: "text", text: "Resposta." }] }) },
    reviewerClient: { createMessage: async () => { reviewerCalls += 1; return { text: "Revisão." }; } },
  }), /must differ from the primary provider/);
  assert.equal(reviewerCalls, 0);
});
