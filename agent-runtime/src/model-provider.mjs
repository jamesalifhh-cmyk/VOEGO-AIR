import { createAnthropicClient } from "./anthropic.mjs";
import { createOpenAIClient } from "./openai.mjs";

export function createModelClient({ environment = process.env, allowPaidCalls = false, fetchImpl, timeoutMs } = {}) {
  const provider = environment.VOEGO_AGENT_PROVIDER || "anthropic";
  const maxOutputTokens = environment.VOEGO_AGENT_MAX_OUTPUT_TOKENS === undefined
    ? undefined
    : Number(environment.VOEGO_AGENT_MAX_OUTPUT_TOKENS);
  if (provider === "anthropic") {
    return createAnthropicClient({
      apiKey: environment.ANTHROPIC_API_KEY || "",
      model: environment.VOEGO_AGENT_MODEL,
      maxOutputTokens,
      allowPaidCalls,
      fetchImpl,
      timeoutMs,
    });
  }
  if (provider === "openai") {
    return createOpenAIClient({
      apiKey: environment.OPENAI_API_KEY || "",
      model: environment.VOEGO_AGENT_OPENAI_MODEL,
      maxOutputTokens,
      allowPaidCalls,
      fetchImpl,
      timeoutMs,
    });
  }
  throw new TypeError("VOEGO_AGENT_PROVIDER must be anthropic or openai.");
}

export const supportedModelProviders = Object.freeze(["anthropic", "openai"]);
