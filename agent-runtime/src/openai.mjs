const API_URL = "https://api.openai.com/v1/responses";
const DEFAULT_MODEL = "gpt-6.2-sol";
const MAX_OUTPUT_TOKENS = 8192;
const MAX_MESSAGES = 20;
const MAX_INPUT_CHARACTERS = 20_000;

function validateTools(tools) {
  if (tools === undefined) return;
  if (!Array.isArray(tools) || tools.length > 20) throw new RangeError("At most 20 tools may be supplied.");
  const names = new Set();
  for (const tool of tools) {
    if (!tool || typeof tool.name !== "string" || !/^[a-z][a-z0-9_]{1,63}$/.test(tool.name) ||
        typeof tool.description !== "string" || !tool.input_schema || typeof tool.input_schema !== "object" ||
        Array.isArray(tool.input_schema)) throw new TypeError("Each tool must have a valid name, description and input schema.");
    if (names.has(tool.name)) throw new TypeError("Tool names must be unique.");
    names.add(tool.name);
  }
}

function toResponsesInput(messages) {
  const output = [];
  for (const message of messages) {
    if (!message || !["user", "assistant"].includes(message.role)) throw new TypeError("Messages must contain only user/assistant roles.");
    if (message.role === "assistant" && message.providerState !== undefined) {
      if (!Array.isArray(message.providerState) || message.providerState.length === 0 || message.providerState.length > 100 ||
          message.providerState.some((item) => !item || typeof item !== "object" || Array.isArray(item))) {
        throw new TypeError("Provider response state must be a non-empty array of response items.");
      }
      output.push(...message.providerState);
      continue;
    }
    if (typeof message.content === "string") {
      output.push({ role: message.role, content: message.content });
      continue;
    }
    if (!Array.isArray(message.content) || message.content.length === 0) throw new TypeError("Message content must be text or a non-empty array of supported blocks.");
    if (message.role === "assistant") {
      for (const block of message.content) {
        if (block?.type === "text" && typeof block.text === "string") {
          output.push({ role: "assistant", content: block.text });
        } else if (block?.type === "tool_use" && typeof block.id === "string" &&
            typeof block.name === "string" && block.input && typeof block.input === "object" && !Array.isArray(block.input)) {
          output.push({ type: "function_call", call_id: block.id, name: block.name, arguments: JSON.stringify(block.input) });
        } else {
          throw new TypeError("Unsupported assistant content block.");
        }
      }
    } else {
      for (const block of message.content) {
        if (block?.type === "tool_result" && typeof block.tool_use_id === "string" &&
            (typeof block.content === "string" || Array.isArray(block.content))) {
          const content = typeof block.content === "string" ? block.content : JSON.stringify(block.content);
          output.push({ type: "function_call_output", call_id: block.tool_use_id, output: content });
        } else if (block?.type === "text" && typeof block.text === "string") {
          output.push({ role: "user", content: block.text });
        } else {
          throw new TypeError("Unsupported user content block.");
        }
      }
    }
  }
  return output;
}

function normalizeOutput(payload, model) {
  if (!Array.isArray(payload.output)) throw new Error("OpenAI returned an invalid response payload.");
  const content = [];
  for (const item of payload.output) {
    if (item?.type === "message" && Array.isArray(item.content)) {
      for (const part of item.content) {
        if (part?.type === "output_text" && typeof part.text === "string") {
          content.push({ type: "text", text: part.text });
        } else if (part?.type === "refusal" && typeof part.refusal === "string") {
          content.push({ type: "text", text: part.refusal });
        }
      }
    } else if (item?.type === "function_call") {
      if (typeof item.call_id !== "string" || typeof item.name !== "string" || typeof item.arguments !== "string") {
        throw new Error("OpenAI returned an invalid function call.");
      }
      let input;
      try { input = JSON.parse(item.arguments); } catch { throw new Error("OpenAI returned malformed tool arguments."); }
      if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("OpenAI returned invalid tool arguments.");
      content.push({ type: "tool_use", id: item.call_id, name: item.name, input });
    }
  }
  const usage = payload.usage ? {
    ...(Number.isFinite(payload.usage.input_tokens) ? { input_tokens: payload.usage.input_tokens } : {}),
    ...(Number.isFinite(payload.usage.output_tokens) ? { output_tokens: payload.usage.output_tokens } : {}),
  } : null;
  return {
    text: content.filter((block) => block.type === "text").map((block) => block.text).join("\n") || payload.output_text || "",
    content,
    ...(content.some((block) => block.type === "tool_use") ? { providerState: payload.output } : {}),
    model: payload.model || model,
    usage,
    stopReason: content.some((block) => block.type === "tool_use")
      ? "tool_use"
      : payload.incomplete_details?.reason || payload.status || null,
  };
}

export function createOpenAIClient(options = {}) {
  const {
    apiKey = process.env.OPENAI_API_KEY,
    model = process.env.VOEGO_AGENT_OPENAI_MODEL || DEFAULT_MODEL,
    maxOutputTokens = Number(process.env.VOEGO_AGENT_MAX_OUTPUT_TOKENS || 2048),
    allowPaidCalls = process.env.VOEGO_AGENT_ALLOW_PAID_CALLS === "true",
    fetchImpl = globalThis.fetch,
    timeoutMs = 45_000,
  } = options;
  if (typeof fetchImpl !== "function") throw new TypeError("A Fetch-compatible implementation is required.");
  if (typeof model !== "string" || !/^[A-Za-z0-9._-]{1,100}$/.test(model)) throw new TypeError("A valid OpenAI model identifier is required.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120_000) throw new RangeError("timeoutMs must be an integer between 1000 and 120000.");
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > MAX_OUTPUT_TOKENS) throw new RangeError(`maxOutputTokens must be between 1 and ${MAX_OUTPUT_TOKENS}.`);

  return {
    async createMessage({ system, messages, tools, signal } = {}) {
      if (!allowPaidCalls) throw new Error("Paid model calls are disabled. Explicitly enable them for a controlled test.");
      if (typeof apiKey !== "string" || apiKey.trim() === "") throw new Error("OPENAI_API_KEY is not configured.");
      if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) throw new TypeError(`Provide between 1 and ${MAX_MESSAGES} conversation messages.`);
      validateTools(tools);
      const inputCharacters = (typeof system === "string" ? system.length : 0) + messages.reduce((sum, message) => {
        const content = Array.isArray(message?.providerState)
          ? JSON.stringify(message.providerState)
          : typeof message?.content === "string" ? message.content : JSON.stringify(message?.content ?? "");
        return sum + content.length;
      }, 0);
      if (inputCharacters > MAX_INPUT_CHARACTERS) throw new RangeError(`Combined system and message input is limited to ${MAX_INPUT_CHARACTERS} characters per request.`);
      if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
      const controller = new AbortController();
      let timedOut = false;
      const onAbort = () => controller.abort(signal.reason ?? new Error("Operation aborted."));
      signal?.addEventListener("abort", onAbort, { once: true });
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort(Object.assign(new Error("OpenAI API request timed out."), { name: "TimeoutError" }));
      }, timeoutMs);
      try {
        const body = {
          model,
          ...(typeof system === "string" && system.trim() ? { instructions: system } : {}),
          input: toResponsesInput(messages),
          max_output_tokens: maxOutputTokens,
          store: false,
          ...(tools?.length ? { tools: tools.map((tool) => ({ type: "function", name: tool.name, description: tool.description, parameters: tool.input_schema })) } : {}),
        };
        const response = await fetchImpl(API_URL, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!response.ok) {
          const requestId = response.headers?.get?.("x-request-id");
          throw new Error(`OpenAI API request failed with HTTP ${response.status}${requestId ? ` (request id: ${requestId})` : ""}.`);
        }
        return normalizeOutput(await response.json(), model);
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
        if (timedOut || error?.name === "TimeoutError") throw new Error("OpenAI API request timed out.");
        if (error?.name === "AbortError") throw new Error("OpenAI API request was aborted.");
        throw error;
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", onAbort);
      }
    },
  };
}

export const openAIDefaults = Object.freeze({ model: DEFAULT_MODEL, maxOutputTokens: 2048, maxAllowedOutputTokens: MAX_OUTPUT_TOKENS });
