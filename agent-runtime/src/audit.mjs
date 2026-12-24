import { randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { estimateModelCost } from "./cost-estimator.mjs";
import { DEPARTMENTS } from "./departments.mjs";
import { listAllSpecialists } from "./specialist-registry.mjs";

const ALLOWED_SPECIALIST_KEYS = new Set(listAllSpecialists().map(({ department, id }) => `${department}:${id}`));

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

function safeSpecialists(specialists) {
  if (!Array.isArray(specialists)) return [];
  const seen = new Set();
  const safe = [];
  for (const entry of specialists) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const department = entry.department;
    const specialistId = entry.specialistId;
    if (!DEPARTMENTS.includes(department) || typeof specialistId !== "string" || !/^[a-z][a-z0-9_]{1,63}$/.test(specialistId)) continue;
    const key = `${department}:${specialistId}`;
    if (!ALLOWED_SPECIALIST_KEYS.has(key)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    safe.push({ department, specialistId });
    if (safe.length === 8) break;
  }
  return safe;
}

function collectSpecialists(result) {
  const candidates = [
    { department: result?.department, specialistId: result?.specialistId },
    ...(Array.isArray(result?.steps)
      ? result.steps.map((step) => ({ department: step?.department, specialistId: step?.specialistId }))
      : []),
  ];
  return safeSpecialists(candidates);
}

function estimateCostSafely({ usage, model, pricing }) {
  try {
    return estimateModelCost({ usage, pricing: pricing.rates, model });
  } catch {
    return null;
  }
}

export function createAuditRecord({ result, environment = process.env, startedAt, finishedAt = Date.now(), pricing, executionId: requestedExecutionId } = {}) {
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new TypeError("An execution result is required.");
  if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt) || finishedAt < startedAt) {
    throw new RangeError("Valid execution timestamps are required.");
  }
  const runId = safeIdentifier(environment.GITHUB_RUN_ID);
  const attempt = safeIdentifier(environment.GITHUB_RUN_ATTEMPT) || "1";
  const executionId = safeIdentifier(requestedExecutionId) || (runId ? `${runId}.${attempt}` : randomUUID());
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
    ...(collectSpecialists(result).length ? { specialists: collectSpecialists(result) } : {}),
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
  const specialists = safeSpecialists(record.specialists)
    .map((entry) => `${entry.department}:${entry.specialistId}`)
    .join(", ");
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
    `| Especialistas | ${specialists || "Não identificado"} |`,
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


const JOURNAL_EVENTS = new Set(["started", "finished"]);

function safeJournalRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new TypeError("A valid audit record is required.");
  }
  const executionId = safeIdentifier(record.executionId);
  if (!executionId) throw new TypeError("A safe execution identifier is required.");
  const status = safeIdentifier(record.status) || "unknown";
  const departments = Array.isArray(record.departments)
    ? [...new Set(record.departments.filter((value) => typeof value === "string" && /^[a-z_]{2,40}$/.test(value)))].slice(0, 8)
    : [];
  const usage = safeUsage(record.usage);
  const specialists = safeSpecialists(record.specialists);
  const startedAt = typeof record.startedAt === "string" && Number.isFinite(Date.parse(record.startedAt))
    ? new Date(record.startedAt).toISOString()
    : null;
  const finishedAt = typeof record.finishedAt === "string" && Number.isFinite(Date.parse(record.finishedAt))
    ? new Date(record.finishedAt).toISOString()
    : null;
  const durationMs = Number.isSafeInteger(record.durationMs) && record.durationMs >= 0 ? record.durationMs : null;
  const modelCalls = Number.isSafeInteger(record.modelCalls) && record.modelCalls >= 0 ? record.modelCalls : null;
  const model = safeIdentifier(record.model);
  const estimatedCost = record.estimatedCost &&
    record.estimatedCost.status === "estimated" &&
    record.estimatedCost.currency === "USD" &&
    record.estimatedCost.pricingSource === "operator_configuration" &&
    Number.isFinite(record.estimatedCost.totalUsd) &&
    record.estimatedCost.totalUsd >= 0
    ? { status: "estimated", currency: "USD", totalUsd: record.estimatedCost.totalUsd, pricingSource: "operator_configuration" }
    : undefined;
  return {
    executionId,
    status,
    departments,
    ...(specialists.length ? { specialists } : {}),
    ...(model ? { model } : {}),
    ...(modelCalls === null ? {} : { modelCalls }),
    ...(usage ? { usage } : {}),
    ...(estimatedCost ? { estimatedCost } : {}),
    ...(startedAt ? { startedAt } : {}),
    ...(finishedAt ? { finishedAt } : {}),
    ...(durationMs === null ? {} : { durationMs }),
  };
}

export async function writeExecutionJournal(record, {
  event,
  directory = ".agent-history",
  append = appendFile,
  makeDirectory,
} = {}) {
  if (!JOURNAL_EVENTS.has(event)) throw new TypeError("Journal event must be started or finished.");
  if (typeof directory !== "string" || directory.trim() === "") {
    throw new TypeError("A journal directory is required.");
  }
  const safeRecord = safeJournalRecord(record);
  const { mkdir } = await import("node:fs/promises");
  await (makeDirectory ?? mkdir)(directory, { recursive: true, mode: 0o700 });
  const { join } = await import("node:path");
  const filePath = join(directory, safeRecord.executionId + ".jsonl");
  const line = JSON.stringify({ event, recordedAt: new Date().toISOString(), record: safeRecord }) + String.fromCharCode(10);
  await append(filePath, line, { encoding: "utf8", mode: 0o600 });
  return filePath;
}

export async function readExecutionJournal(filePath, {
  read = async (path) => {
    const { readFile } = await import("node:fs/promises");
    return readFile(path, "utf8");
  },
} = {}) {
  if (typeof filePath !== "string" || filePath.trim() === "" || filePath.length > 1024) {
    throw new TypeError("A bounded journal file path is required.");
  }
  if (typeof read !== "function") throw new TypeError("Journal reader must be a function.");
  const contents = await read(filePath);
  if (typeof contents !== "string" || new TextEncoder().encode(contents).byteLength > 10_000_000) {
    throw new RangeError("Execution journal must be text no larger than 10 MB.");
  }
  const lines = contents.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length > 10_000) throw new RangeError("Execution journal contains more than 10000 events.");
  return lines.map((line) => {
    let entry;
    try { entry = JSON.parse(line); } catch {
      throw new TypeError("Execution journal contains malformed JSON.");
    }
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        !JOURNAL_EVENTS.has(entry.event) ||
        typeof entry.recordedAt !== "string" || !Number.isFinite(Date.parse(entry.recordedAt))) {
      throw new TypeError("Execution journal contains an invalid event envelope.");
    }
    return {
      event: entry.event,
      recordedAt: new Date(entry.recordedAt).toISOString(),
      record: safeJournalRecord(entry.record),
    };
  });
}

export function classifyExecutionRecovery(records) {
  if (!Array.isArray(records) || records.length > 10_000) {
    throw new RangeError("Recovery history must be an array containing at most 10000 records.");
  }
  const latestByExecution = new Map();
  for (const entry of records) {
    const wrapped = entry && typeof entry === "object" && !Array.isArray(entry) && entry.record
      ? entry
      : { event: "finished", record: entry };
    if (!JOURNAL_EVENTS.has(wrapped.event)) throw new TypeError("Recovery history contains an unsupported journal event.");
    const record = safeJournalRecord(wrapped.record);
    latestByExecution.set(record.executionId, { event: wrapped.event, record });
  }
  const interrupted = [...latestByExecution.values()]
    .filter((entry) => entry.event === "started")
    .map(({ record }) => Object.freeze({
      executionId: record.executionId,
      status: "interrupted_needs_review",
      startedAt: record.startedAt ?? null,
      departments: record.departments,
      recoveryAction: "human_review_before_manual_rerun",
    }))
    .sort((left, right) => (left.startedAt ?? "").localeCompare(right.startedAt ?? ""));
  return Object.freeze({
    totalExecutions: latestByExecution.size,
    completedExecutions: latestByExecution.size - interrupted.length,
    interruptedExecutions: interrupted.length,
    interrupted: Object.freeze(interrupted),
    automaticReplay: false,
  });
}

export function formatExecutionRecoveryReport(report) {
  if (!report || typeof report !== "object" || !Array.isArray(report.interrupted) ||
      !Number.isInteger(report.totalExecutions) || !Number.isInteger(report.interruptedExecutions) ||
      report.interrupted.length > 10_000) {
    throw new TypeError("A valid execution recovery report is required.");
  }
  const rows = report.interrupted.map((entry) => {
    const id = safeIdentifier(entry.executionId) ?? "invalid-id";
    const startedAt = typeof entry.startedAt === "string" && Number.isFinite(Date.parse(entry.startedAt))
      ? new Date(entry.startedAt).toISOString()
      : "timestamp unavailable";
    const departments = Array.isArray(entry.departments)
      ? entry.departments.filter((value) => typeof value === "string" && /^[a-z_]{2,40}$/.test(value)).join(", ")
      : "";
    return "| " + id + " | " + startedAt + " | " + (departments || "unknown") + " | Review before manual rerun |";
  });
  return [
    "# Agent execution recovery report",
    "",
    "- Total executions: " + report.totalExecutions,
    "- Interrupted executions: " + report.interruptedExecutions,
    "- Automatic replay: disabled",
    "- Estimated model cost (USD): " + (report.ledger?.estimatedCostUsd === null || report.ledger?.estimatedCostUsd === undefined ? "not configured" : report.ledger.estimatedCostUsd.toFixed(8)),
    "- Priced executions: " + (report.ledger?.pricedExecutions ?? 0),
    "- Unpriced executions: " + (report.ledger?.unpricedExecutions ?? report.totalExecutions),
    "- Input tokens: " + (report.ledger?.usage?.input_tokens ?? 0),
    "- Output tokens: " + (report.ledger?.usage?.output_tokens ?? 0),
    "",
    "| Execution | Started at (UTC) | Departments | Required action |",
    "|---|---|---|---|",
    ...(rows.length ? rows : ["| None | — | — | No manual recovery needed |"]),
    "",
    "Task text, model output, tool payloads and credentials are not included.",
    "",
  ].join("\n");
}

export async function inspectExecutionHistory(fileName, {
  directory = ".agent-history",
  read,
} = {}) {
  if (typeof fileName !== "string" || !/^[A-Za-z0-9._-]{1,100}\.jsonl$/.test(fileName)) {
    throw new TypeError("History inspection accepts only a JSONL filename, not a path.");
  }
  if (typeof directory !== "string" || directory.trim() === "" || directory.length > 1024) {
    throw new TypeError("A bounded history directory is required.");
  }
  const { join } = await import("node:path");
  const filePath = join(directory, fileName);
  const entries = await readExecutionJournal(filePath, read ? { read } : {});
  const recovery = classifyExecutionRecovery(entries);
  const ledger = aggregateAuditRecords(entries);
  return Object.freeze({
    fileName,
    recovery,
    ledger,
    markdown: formatExecutionRecoveryReport({ ...recovery, ledger }),
  });
}

export function aggregateAuditRecords(records) {
  if (!Array.isArray(records) || records.length > 10_000) {
    throw new RangeError("Audit history must be an array containing at most 10000 records.");
  }
  const latestByExecution = new Map();
  for (const entry of records) {
    const wrapped = entry && typeof entry === "object" && !Array.isArray(entry) && entry.record
      ? entry
      : { event: "finished", record: entry };
    if (!JOURNAL_EVENTS.has(wrapped.event)) throw new TypeError("Audit history contains an unsupported journal event.");
    const safe = safeJournalRecord(wrapped.record);
    latestByExecution.set(safe.executionId, { event: wrapped.event, record: safe });
  }
  const effectiveRecords = [...latestByExecution.values()].map((entry) => entry.record);
  const byStatus = {};
  const usage = {
    input_tokens: 0,
    output_tokens: 0,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
  };
  let estimatedCostUsd = 0;
  let pricedExecutions = 0;
  let totalDurationMs = 0;
  for (const safe of effectiveRecords) {
    byStatus[safe.status] = (byStatus[safe.status] ?? 0) + 1;
    for (const [key, value] of Object.entries(safe.usage ?? {})) usage[key] += value;
    if (safe.estimatedCost) {
      estimatedCostUsd += safe.estimatedCost.totalUsd;
      pricedExecutions += 1;
    }
    totalDurationMs += safe.durationMs ?? 0;
  }
  return Object.freeze({
    totalExecutions: effectiveRecords.length,
    byStatus: Object.freeze(byStatus),
    usage: Object.freeze(usage),
    estimatedCostUsd: pricedExecutions ? Number(estimatedCostUsd.toFixed(8)) : null,
    pricedExecutions,
    unpricedExecutions: effectiveRecords.length - pricedExecutions,
    totalDurationMs,
  });
}
