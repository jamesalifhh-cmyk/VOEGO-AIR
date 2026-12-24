const MAX_STEPS = 4;
const MAX_TOOL_CALLS = 4;
const MAX_TOOL_RESULT_CHARACTERS = 4_000;
const USAGE_FIELDS = new Set(["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"]);

function safeToolResult(value) {
  const serialized = JSON.stringify(value) ?? "null";
  if (serialized.length > MAX_TOOL_RESULT_CHARACTERS) {
    throw new RangeError("Tool result exceeds the 4000-character limit.");
  }
  return serialized;
}

function getToolUseBlocks(response) {
  if (!Array.isArray(response.content)) return [];
  return response.content.filter((block) => block?.type === "tool_use");
}

export async function runAgentLoop({
  client,
  toolRegistry,
  system,
  task,
  maxSteps = MAX_STEPS,
  maxToolCalls = MAX_TOOL_CALLS,
  signal,
} = {}) {
  if (!client || typeof client.createMessage !== "function") throw new TypeError("A model client is required.");
  if (!toolRegistry || typeof toolRegistry.listTools !== "function" || typeof toolRegistry.execute !== "function") {
    throw new TypeError("A tool registry is required.");
  }
  if (typeof task !== "string" || task.trim() === "") throw new TypeError("A non-empty task is required.");
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > MAX_STEPS) throw new RangeError("maxSteps must be between 1 and 4.");
  if (!Number.isInteger(maxToolCalls) || maxToolCalls < 1 || maxToolCalls > MAX_TOOL_CALLS) throw new RangeError("maxToolCalls must be between 1 and 4.");

  const tools = toolRegistry.listTools();
  if (!Array.isArray(tools) || tools.length === 0) throw new Error("No tools are available to the Agent.");
  const messages = [{ role: "user", content: task.trim() }];
  let toolCalls = 0;
  let steps = 0;
  let lastResponse;
  const totalUsage = {};
  const addUsage = (usage) => {
    if (!usage || typeof usage !== "object") return;
    for (const [key, value] of Object.entries(usage)) {
      if (USAGE_FIELDS.has(key) && typeof value === "number" && Number.isFinite(value) && value >= 0) {
        totalUsage[key] = (totalUsage[key] || 0) + value;
      }
    }
  };
  const usageSnapshot = () => {
    if (Object.keys(totalUsage).length) return { ...totalUsage };
    if (!lastResponse?.usage || typeof lastResponse.usage !== "object" || Array.isArray(lastResponse.usage)) return null;
    const safe = Object.fromEntries(Object.entries(lastResponse.usage).filter(([key, value]) =>
      USAGE_FIELDS.has(key) && typeof value === "number" && Number.isFinite(value) && value >= 0,
    ));
    return Object.keys(safe).length ? safe : null;
  };

  while (steps < maxSteps) {
    if (signal?.aborted) return { status: "cancelled", text: "Execução cancelada.", model: lastResponse?.model || null, usage: usageSnapshot(), steps, toolCalls, stopReason: "aborted" };
    steps += 1;
    lastResponse = await client.createMessage({ system, messages, tools, signal });
    addUsage(lastResponse.usage);
    if (signal?.aborted) return { status: "cancelled", text: "Execução cancelada.", model: lastResponse?.model || null, usage: usageSnapshot(), steps, toolCalls, stopReason: "aborted" };
    const calls = getToolUseBlocks(lastResponse);

    if (calls.length === 0) {
      return {
        status: "completed",
        text: lastResponse.text || "",
        model: lastResponse.model || null,
        usage: usageSnapshot(),
        steps,
        toolCalls,
        stopReason: lastResponse.stopReason || null,
      };
    }

    if (toolCalls + calls.length > maxToolCalls) {
      return {
        status: "limit_reached",
        text: lastResponse.text || "O Agent atingiu o limite de chamadas de ferramentas.",
        model: lastResponse.model || null,
        usage: usageSnapshot(),
        steps,
        toolCalls,
        stopReason: "tool_call_limit",
      };
    }

    messages.push({
      role: "assistant",
      content: lastResponse.content,
      ...(Array.isArray(lastResponse.providerState) ? { providerState: lastResponse.providerState } : {}),
    });
    const results = [];
    for (const call of calls) {
      if (signal?.aborted) return { status: "cancelled", text: "Execução cancelada.", model: lastResponse?.model || null, usage: usageSnapshot(), steps, toolCalls, stopReason: "aborted" };
      toolCalls += 1;
      try {
        const result = await toolRegistry.execute(call.name, call.input, { signal });
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: safeToolResult(result.data),
        });
      } catch (error) {
        if (signal?.aborted) return { status: "cancelled", text: "Execução cancelada.", model: lastResponse?.model || null, usage: usageSnapshot(), steps, toolCalls, stopReason: "aborted" };
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          is_error: true,
          content: error?.name === "ActionNotAllowedError"
            ? "A política de segurança bloqueou esta ação."
            : "A ferramenta falhou na validação ou execução; nenhum detalhe interno foi disponibilizado.",
        });
      }
    }
    messages.push({ role: "user", content: results });
  }

  return {
    status: "limit_reached",
    text: lastResponse?.text || "O Agent atingiu o limite de etapas.",
    model: lastResponse?.model || null,
    usage: usageSnapshot(),
    steps,
    toolCalls,
    stopReason: "step_limit",
  };
}
