const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const DEFAULT_MODEL = "claude-sonnet-5-6";
const MAX_ALLOWED_OUTPUT_TOKENS = 8192;
const MAX_MESSAGES = 20;
const MAX_INPUT_CHARACTERS = 20_000;

export function createAnthropicClient(options = {}) {
  const {
    apiKey = process.env.ANTHROPIC_API_KEY,
    model = process.env.VOEGO_AGENT_MODEL || DEFAULT_MODEL,
    maxOutputTokens = Number(process.env.VOEGO_AGENT_MAX_OUTPUT_TOKENS || 2048),
    allowPaidCalls = process.env.VOEGO_AGENT_ALLOW_PAID_CALLS === "true",
    fetchImpl = globalThis.fetch,
    timeoutMs = 45_000,
  } = options;

  if (typeof fetchImpl !== "function") throw new TypeError("A Fetch-compatible implementation is required.");
  if (typeof model !== "string" || model.trim() === "" || model.length > 100) throw new TypeError("A valid Anthropic model identifier is required.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120_000) throw new RangeError("timeoutMs must be an integer between 1000 and 120000.");
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > MAX_ALLOWED_OUTPUT_TOKENS) {
    throw new RangeError(`maxOutputTokens must be an integer between 1 and ${MAX_ALLOWED_OUTPUT_TOKENS}.`);
  }

  return {
    async createMessage({ system, messages }) {
      if (!allowPaidCalls) throw new Error("Paid model calls are disabled. Explicitly enable them for a controlled test.");
      if (typeof apiKey !== "string" || apiKey.trim() === "") throw new Error("ANTHROPIC_API_KEY is not configured.");
      if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) throw new TypeError(`Provide between 1 and ${MAX_MESSAGES} conversation messages.`);
      let inputCharacters = typeof system === "string" ? system.length : 0;
      for (const message of messages) {
        if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
          throw new TypeError("Messages must contain only user/assistant roles with text content.");
        }
        inputCharacters += message.content.length;
      }
      if (inputCharacters > MAX_INPUT_CHARACTERS) throw new RangeError(`Combined system and message input is limited to ${MAX_INPUT_CHARACTERS} characters per request.`);

      const body = { model, max_tokens: maxOutputTokens, messages };
      if (typeof system === "string" && system.trim() !== "") body.system = system;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(API_URL, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": API_VERSION,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!response.ok) {
          const requestId = response.headers?.get?.("request-id");
          const suffix = requestId ? ` (request id: ${requestId})` : "";
          throw new Error(`Anthropic API request failed with HTTP ${response.status}${suffix}.`);
        }

        const payload = await response.json();
        const text = Array.isArray(payload.content)
          ? payload.content.filter((part) => part.type === "text").map((part) => part.text).join("\n")
          : "";
        if (!text) throw new Error("Anthropic returned no text content.");

        return {
          text,
          model: payload.model || model,
          usage: payload.usage || null,
          stopReason: payload.stop_reason || null,
        };
      } catch (error) {
        if (error?.name === "AbortError") throw new Error("Anthropic API request timed out.");
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

export const anthropicDefaults = Object.freeze({
  model: DEFAULT_MODEL,
  maxOutputTokens: 2048,
  maxAllowedOutputTokens: MAX_ALLOWED_OUTPUT_TOKENS,
});
