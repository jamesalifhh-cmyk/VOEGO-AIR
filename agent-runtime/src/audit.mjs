import { randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";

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
    USAGE_FIELDS.has(key) && typeof value === "number" && Number.isFinite(value) && value >= 0,
  );
  return entries.length ? Object.fromEntries(entries) : null;
}

export function createAuditRecord({ result, environment = process.env, startedAt, finishedAt = Date.now() } = {}) {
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
  return Object.freeze({
    executionId,
    status,
    departments: collectDepartments(result),
    ...(model ? { model } : {}),
    ...(Number.isInteger(result.modelCalls) && result.modelCalls >= 0 ? { modelCalls: result.modelCalls } : {}),
    ...(usage ? { usage } : {}),
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    durationMs: finishedAt - startedAt,
  });
}

export function formatAuditSummary(record) {
  const departments = record.departments.length ? record.departments.join(", ") : "Não identificado";
  const usage = record.usage
    ? Object.entries(record.usage).map(([key, value]) => `${key}: ${value}`).join(" · ")
    : "Não informado";
  return [
    "## Auditoria da execução do Agent",
    "",
    "| Campo | Valor |",
    "|---|---|",
    `| Identificador | ${record.executionId} |`,
    `| Estado | ${record.status} |`,
    `| Departamentos | ${departments} |`,
    `| Modelo | ${record.model || "Não informado"} |`,
    `| Chamadas de modelo | ${record.modelCalls ?? "Não informado"} |`,
    `| Uso de tokens | ${usage} |`,
    `| Início | ${record.startedAt} |`,
    `| Fim | ${record.finishedAt} |`,
    `| Duração | ${record.durationMs} ms |`,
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
