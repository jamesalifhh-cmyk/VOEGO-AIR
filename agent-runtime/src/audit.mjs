import { randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { estimateModelCost } from "./cost-estimator.mjs";

const USAGE_FIELDS = new Set([
  "input_tokens",
  "output_tokens",
  "cache_creation_input_tokens",
  "cache_read_input_tokens",
]);

function safeIdentifier(value) {
  return typeof value === "string" && /^[A-Za-z0-9._-]{1,80}$/.test(value) ? value : null;
}

function collectDepartments(result) {
  const values = [
    result?.department,
    ...(Array.isArray(result?.plan) ? result.plan.map((step) => step?.department) : []),
    ...(Array.isArray(result?.steps) ? result.steps.map((step) => step?.department) : []),
  ];
  return [...new Set(values.filter((value) => typeof value === "string" && /^[a-z_]{2,40}$/.test(value)))].slice(0, 8);
}

function safeUsage(usage) {
  if (!usage || typeof usage !== "object" || Array.isArray(usage)) return null;
  const entries = Object.entries(usage).filter(([key, value]) =>
    USAGE_FIELDS.has(key) && Number.isSafeInteger(value) && value >= 0,
  );
  return entries.length ? Object.fromEntries(entries) : null;
}

function estimateCostSafely({ usage, model, pricing }) {
  try {
    return estimateModelCost({ usage, pricing: pricing.rates, model });
  } catch {
    return null;
  }
}

export function createAuditRecord({ result, environment = process.env, startedAt, finishedAt = Date.now(), pricing } = {}) {
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new TypeError("An execution result is required.");
  if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt) || finishedAt < startedAt) {
    throw new RangeError("Valid execution timestamps are required.");
  }
  const runId = safeIdentifier(environment.GITHUB_RUN_ID);
  const attempt = safeIdentifier(environment.GITHUB_RUN_ATTEMPT) || "1";
  const executionId = runId ? `${runId}.${attempt}` : randomUUID();
  const status = typeof result.status === "string" && /^[a-z_]{2,40}$/.test(result.status)
    ? result.status
    : "unknown";
  const model = safeIdentifier(result.model) || safeIdentifier(result.planning?.model);
  const usage = safeUsage(result.usage);
  const cost = pricing && model && pricing.model === model && usage
    ? estimateCostSafely({ usage, model, pricing })
    : null;
  return Object.freeze({
    executionId,
    status,
    departments: collectDepartments(result),
    ...(model ? { model } : {}),
    ...(Number.isInteger(result.modelCalls) && result.modelCalls >= 0 ? { modelCalls: result.modelCalls } : {}),
    ...(usage ? { usage } : {}),
    ...(cost?.status === "estimated" ? { estimatedCost: cost } : {}),
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    durationMs: finishedAt - startedAt,
  });
}

export function formatAuditSummary(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new TypeError("A valid audit record is required.");
  }
  const departments = Array.isArray(record.departments)
    ? [...new Set(record.departments.filter((value) => typeof value === "string" && /^[a-z_]{2,40}$/.test(value)))].slice(0, 8).join(", ")
    : "";
  const usage = safeUsage(record.usage);
  const usageText = usage
    ? Object.entries(usage).map(([key, value]) => `${key}: ${value}`).join(" · ")
    : "Não informado";
  const estimatedCost = record.estimatedCost &&
    record.estimatedCost.status === "estimated" &&
    record.estimatedCost.currency === "USD" &&
    record.estimatedCost.pricingSource === "operator_configuration" &&
    Number.isFinite(record.estimatedCost.totalUsd) && record.estimatedCost.totalUsd >= 0
    ? `USD $${record.estimatedCost.totalUsd.toFixed(8)} (estimado)`
    : "Não configurado";
  const timestamp = (value) => typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) ? value : "Não informado";
  const duration = Number.isFinite(record.durationMs) && record.durationMs >= 0
    ? Math.floor(record.durationMs)
    : "Não informado";
  const modelCalls = Number.isInteger(record.modelCalls) && record.modelCalls >= 0
    ? record.modelCalls
    : "Não informado";
  return [
    "## Auditoria da execução do Agent",
    "",
    "| Campo | Valor |",
    "|---|---|",
    `| Identificador | ${safeIdentifier(record.executionId) || "Não informado"} |`,
    `| Estado | ${safeIdentifier(record.status) || "unknown"} |`,
    `| Departamentos | ${departments || "Não identificado"} |`,
    `| Modelo | ${safeIdentifier(record.model) || "Não informado"} |`,
    `| Chamadas de modelo | ${modelCalls} |`,
    `| Uso de tokens | ${usageText} |`,
    `| Custo estimado | ${estimatedCost} |`,
    `| Início | ${timestamp(record.startedAt)} |`,
    `| Fim | ${timestamp(record.finishedAt)} |`,
    `| Duração | ${duration} ms |`,
    "",
    "_O registro não contém a tarefa original, respostas do modelo, conteúdo de ferramentas ou credenciais._",
    "",
  ].join("\n");
}

export async function writeGitHubAuditSummary(record, {
  environment = process.env,
  append = appendFile,
} = {}) {
  const summaryPath = environment.GITHUB_STEP_SUMMARY;
  if (typeof summaryPath !== "string" || summaryPath.trim() === "") return false;
  await append(summaryPath, formatAuditSummary(record), { encoding: "utf8", mode: 0o600 });
  return true;
}
