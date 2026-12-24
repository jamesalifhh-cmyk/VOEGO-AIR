const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const DEFAULT_MODEL = "claude-sonnet-5-6";

export class ClaudeApiError extends Error {
  constructor(message, status = 0, requestId = undefined) {
    super(message);
    this.name = "ClaudeApiError";
    this.status = status;
    this.requestId = requestId;
  }
}

export function createClaudeClient({
  apiKey = process.env.ANTHROPIC_API_KEY,
  model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
  workspaceId = process.env.ANTHROPIC_WORKSPACE_ID,
  fetchImpl = globalThis.fetch,
  timeoutMs = 60_000,
} = {}) {
  if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
    throw new Error("ANTHROPIC_API_KEY não configurada no ambiente seguro.");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("Este runtime precisa oferecer suporte a fetch.");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 300_000) {
    throw new RangeError("timeoutMs deve estar entre 1000 e 300000.");
  }

  return Object.freeze({
    model,
    async sendMessage({ prompt, system, maxTokens = 1200, signal } = {}) {
      if (typeof prompt !== "string" || prompt.trim().length === 0) {
        throw new TypeError("prompt deve ser um texto não vazio.");
      }
      if (prompt.length > 100_000) {
        throw new RangeError("prompt excede o limite de 100000 caracteres.");
      }
      if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) {
        throw new RangeError("maxTokens deve estar entre 1 e 8192.");
      }
      if (system !== undefined && (typeof system !== "string" || system.length > 20_000)) {
        throw new TypeError("system deve ser um texto de até 20000 caracteres.");
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new Error("Claude API timeout")), timeoutMs);
      const abortFromCaller = () => controller.abort(signal.reason);
      if (signal) {
        if (signal.aborted) controller.abort(signal.reason);
        else signal.addEventListener("abort", abortFromCaller, { once: true });
      }

      const headers = {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": API_VERSION,
      };
      if (workspaceId) headers["anthropic-workspace-id"] = workspaceId;

      try {
        const response = await fetchImpl(API_URL, {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            model,
            max_tokens: maxTokens,
            ...(system ? { system } : {}),
            messages: [{ role: "user", content: prompt.trim() }],
          }),
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          const message = payload?.error?.message || `Anthropic API respondeu HTTP ${response.status}.`;
          throw new ClaudeApiError(message, response.status, response.headers?.get?.("request-id") || undefined);
        }

        const text = Array.isArray(payload?.content)
          ? payload.content.filter((block) => block.type === "text").map((block) => block.text).join("\n")
          : "";
        if (!text) throw new ClaudeApiError("A API Claude retornou uma resposta sem conteúdo textual.");

        return Object.freeze({
          text,
          model: payload.model || model,
          id: payload.id,
          stopReason: payload.stop_reason,
          usage: payload.usage || null,
        });
      } catch (error) {
        if (error instanceof ClaudeApiError) throw error;
        if (controller.signal.aborted) {
          throw new ClaudeApiError("A chamada à Claude foi cancelada ou excedeu o tempo limite.");
        }
        throw new ClaudeApiError("Não foi possível comunicar com a API Anthropic.");
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abortFromCaller);
      }
    },
  });
}
