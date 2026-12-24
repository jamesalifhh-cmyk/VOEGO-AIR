const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const DEFAULT_MODEL = "claude-sonnet-5-6";
const MAX_ALLOWED_OUTPUT_TOKENS = 8192;
const MAX_MESSAGES = 20;
const MAX_INPUT_CHARACTERS = 20_000;
const ALLOWED_BLOCK_TYPES = new Set(["text", "tool_use", "tool_result"]);

function validateContentBlock(block) {
  if (!block || typeof block !== "object" || !ALLOWED_BLOCK_TYPES.has(block.type)) {
    throw new TypeError("Unsupported message content block.");
  }
  if (block.type === "text" && typeof block.text !== "string") {
    throw new TypeError("Text content blocks must contain text.");
  }
  if (block.type === "tool_use") {
    if (typeof block.id !== "string" || typeof block.name !== "string" ||
        !block.input || typeof block.input !== "object" || Array.isArray(block.input)) {
      throw new TypeError("Tool-use blocks must contain an id, name and JSON object input.");
    }
  }
  if (block.type === "tool_result") {
    if (typeof block.tool_use_id !== "string" ||
        !(typeof block.content === "string" || Array.isArray(block.content))) {
      throw new TypeError("Tool-result blocks must reference a tool call and contain text or blocks.");
    }
  }
}

function validateTools(tools) {
  if (tools === undefined) return;
  if (!Array.isArray(tools) || tools.length > 20) throw new RangeError("At most 20 tools may be supplied.");
  const names = new Set();
  for (const tool of tools) {
    if (!tool || typeof tool.name !== "string" || !/^[a-z][a-z0-9_]{1,63}$/.test(tool.name) ||
        typeof tool.description !== "string" || !tool.input_schema || typeof tool.input_schema !== "object") {
      throw new TypeError("Each tool must have a valid name, description and input schema.");
    }
    if (names.has(tool.name)) throw new TypeError("Tool names must be unique.");
    names.add(tool.name);
  }
}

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
    async createMessage({ system, messages, tools, signal } = {}) {
      if (!allowPaidCalls) throw new Error("Paid model calls are disabled. Explicitly enable them for a controlled test.");
      if (typeof apiKey !== "string" || apiKey.trim() === "") throw new Error("ANTHROPIC_API_KEY is not configured.");
      if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) throw new TypeError(`Provide between 1 and ${MAX_MESSAGES} conversation messages.`);
      validateTools(tools);

      let inputCharacters = typeof system === "string" ? system.length : 0;
      for (const message of messages) {
        if (!message || !["user", "assistant"].includes(message.role)) {
          throw new TypeError("Messages must contain only user/assistant roles.");
        }
        if (typeof message.content === "string") {
          inputCharacters += message.content.length;
        } else if (Array.isArray(message.content) && message.content.length > 0) {
          for (const block of message.content) validateContentBlock(block);
          inputCharacters += JSON.stringify(message.content).length;
        } else {
          throw new TypeError("Message content must be text or a non-empty array of supported content blocks.");
        }
      }
      if (inputCharacters > MAX_INPUT_CHARACTERS) throw new RangeError(`Combined system and message input is limited to ${MAX_INPUT_CHARACTERS} characters per request.`);

      const body = { model, max_tokens: maxOutputTokens, messages };
      if (typeof system === "string" && system.trim() !== "") body.system = system;
      if (tools?.length) body.tools = tools;

      if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
      const controller = new AbortController();
      let timedOut = false;
      const onAbort = () => controller.abort(signal.reason ?? new Error("Operation aborted."));
      signal?.addEventListener("abort", onAbort, { once: true });
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort(Object.assign(new Error("Anthropic API request timed out."), { name: "TimeoutError" }));
      }, timeoutMs);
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
        if (!Array.isArray(payload.content)) throw new Error("Anthropic returned an invalid content payload.");
        for (const block of payload.content) validateContentBlock(block);
        const text = payload.content.filter((part) => part.type === "text").map((part) => part.text).join("\n");

        return {
          text,
          content: payload.content,
          model: payload.model || model,
          usage: payload.usage || null,
          stopReason: payload.stop_reason || null,
        };
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
        if (timedOut || error?.name === "TimeoutError") throw new Error("Anthropic API request timed out.");
        if (error?.name === "AbortError") throw new Error("Anthropic API request was aborted.");
        throw error;
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", onAbort);
      }
    },
  };
}

export const anthropicDefaults = Object.freeze({
  model: DEFAULT_MODEL,
  maxOutputTokens: 2048,
  maxAllowedOutputTokens: MAX_ALLOWED_OUTPUT_TOKENS,
});
