import { createAnthropicClient } from "./anthropic.mjs";
import { createOpenAIClient } from "./openai.mjs";

export function createModelClient({ environment = process.env, allowPaidCalls = false, fetchImpl, timeoutMs } = {}) {
  const provider = environment.VOEGO_AGENT_PROVIDER || "anthropic";
  if (provider === "anthropic") {
    return createAnthropicClient({ allowPaidCalls, fetchImpl, timeoutMs });
  }
  if (provider === "openai") {
    return createOpenAIClient({ allowPaidCalls, fetchImpl, timeoutMs });
  }
  throw new TypeError("VOEGO_AGENT_PROVIDER must be anthropic or openai.");
}

export const supportedModelProviders = Object.freeze(["anthropic", "openai"]);
