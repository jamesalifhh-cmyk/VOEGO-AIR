import { createClaudeClient } from "../src/anthropic-client.mjs";

const client = createClaudeClient();
const result = await client.sendMessage({
  prompt: "Responda somente com: VOEGO_CLAUDE_CONNECTION_OK",
  maxTokens: 32,
  system: "Você está verificando uma integração. Seja breve.",
});

if (!result.text.includes("VOEGO_CLAUDE_CONNECTION_OK")) {
  throw new Error("A resposta da Claude não correspondeu ao teste de conectividade.");
}

console.log(JSON.stringify({
  status: "connected",
  model: result.model,
  stopReason: result.stopReason,
  inputTokens: result.usage?.input_tokens ?? null,
  outputTokens: result.usage?.output_tokens ?? null,
}));
