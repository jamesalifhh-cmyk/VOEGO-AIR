import test from "node:test";
import assert from "node:assert/strict";
import { createAuditRecord, formatAuditSummary, writeGitHubAuditSummary } from "./audit.mjs";

test("creates a bounded audit record without task or response payloads", () => {
  const record = createAuditRecord({
    result: {
      status: "completed",
      department: "engineering",
      result: "PRIVATE TASK RESULT",
      plan: [{ department: "research", task: "PRIVATE TASK" }],
      usage: { input_tokens: 12, output_tokens: 8, secret: "never", invalid: NaN },
      model: "claude-sonnet",
      modelCalls: 2,
    },
    environment: { GITHUB_RUN_ID: "12345", GITHUB_RUN_ATTEMPT: "2" },
    startedAt: 1000,
    finishedAt: 1750,
  });
  assert.equal(record.executionId, "12345.2");
  assert.equal(record.durationMs, 750);
  assert.deepEqual(record.departments, ["engineering", "research"]);
  assert.deepEqual(record.usage, { input_tokens: 12, output_tokens: 8 });
  assert.equal("result" in record, false);
  assert.equal("plan" in record, false);
  assert.equal(JSON.stringify(record).includes("PRIVATE"), false);
});

test("formats a summary without task text, model output or unapproved usage fields", () => {
  const record = createAuditRecord({
    result: { status: "failed", result: "SECRET_RESPONSE", usage: { input_tokens: 1, api_key: "SECRET" } },
    environment: {},
    startedAt: 1000,
    finishedAt: 1000,
  });
  const summary = formatAuditSummary(record);
  assert.match(summary, /Auditoria da execução/);
  assert.doesNotMatch(summary, /SECRET_RESPONSE|SECRET|api_key/);
  assert.match(summary, /Duração \| 0 ms/);
});

test("writes the audit summary only when GitHub provides its summary path", async () => {
  const writes = [];
  const append = async (...args) => writes.push(args);
  const record = createAuditRecord({ result: { status: "completed" }, environment: {}, startedAt: 1000, finishedAt: 1100 });
  assert.equal(await writeGitHubAuditSummary(record, { environment: {}, append }), false);
  assert.equal(await writeGitHubAuditSummary(record, { environment: { GITHUB_STEP_SUMMARY: "/tmp/summary.md" }, append }), true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], "/tmp/summary.md");
  assert.match(writes[0][1], /Identificador/);
});


test("sanitizes untrusted audit summary fields before writing Markdown", () => {
  const summary = formatAuditSummary({
    executionId: "123| [injected](https://evil.invalid)",
    status: "completed|\n## Injected heading",
    departments: ["engineering", "research|injected", "legal"],
    model: "mock|[link](https://evil.invalid)",
    modelCalls: -1,
    usage: { input_tokens: 4, api_key: "private", output_tokens: -2 },
    startedAt: "not-a-date",
    finishedAt: "2026-12-23T10:00:00.000Z",
    durationMs: -1,
  });
  assert.doesNotMatch(summary, /evil\.invalid|Injected heading|api_key|private/);
  assert.match(summary, /engineering, legal/);
  assert.match(summary, /Início \| Não informado/);
  assert.match(summary, /Fim \| 2026-12-23T10:00:00.000Z/);
  assert.match(summary, /Chamadas de modelo \| Não informado/);
  assert.match(summary, /Duração \| Não informado/);
});

test("rejects malformed audit summary records", () => {
  assert.throws(() => formatAuditSummary(null), /valid audit record/);
  assert.throws(() => formatAuditSummary([]), /valid audit record/);
});

test("includes a cost estimate only when explicit pricing matches the recorded model", () => {
  const result = createAuditRecord({
    result: { status: "completed", model: "model-a", usage: { input_tokens: 1_000_000, output_tokens: 100_000 } },
    environment: {},
    pricing: { model: "model-a", rates: { input_tokens: 2, output_tokens: 10 } },
    startedAt: 1000,
    finishedAt: 1200,
  });
  assert.equal(result.estimatedCost.totalUsd, 3);
  assert.equal(result.estimatedCost.currency, "USD");

  const mismatched = createAuditRecord({
    result: { status: "completed", model: "model-a", usage: { input_tokens: 1_000_000 } },
    environment: {},
    pricing: { model: "model-b", rates: { input_tokens: 2 } },
    startedAt: 1000,
    finishedAt: 1200,
  });
  assert.equal("estimatedCost" in mismatched, false);
});

test("does not estimate cost when an explicit rate is missing", () => {
  const record = createAuditRecord({
    result: { status: "completed", model: "model-a", usage: { input_tokens: 10, cache_read_input_tokens: 5 } },
    environment: {},
    pricing: { model: "model-a", rates: { input_tokens: 2 } },
    startedAt: 1000,
    finishedAt: 1200,
  });
  assert.equal("estimatedCost" in record, false);
});

test("renders only validated configured cost estimates in the audit summary", () => {
  const valid = formatAuditSummary({
    executionId: "run-1",
    status: "completed",
    departments: [],
    estimatedCost: {
      status: "estimated",
      currency: "USD",
      totalUsd: 1.25,
      pricingSource: "operator_configuration",
    },
    startedAt: "2026-12-23T10:00:00.000Z",
    finishedAt: "2026-12-23T10:00:01.000Z",
    durationMs: 1000,
  });
  assert.match(valid, /USD \$1\.25000000 \(estimado\)/);

  const invalid = formatAuditSummary({
    executionId: "run-2",
    status: "completed",
    estimatedCost: { status: "estimated", currency: "USD", totalUsd: 1.25, pricingSource: "untrusted" },
    startedAt: "2026-12-23T10:00:00.000Z",
    finishedAt: "2026-12-23T10:00:01.000Z",
    durationMs: 1000,
  });
  assert.match(invalid, /Custo estimado \| Não configurado/);
});

test("keeps execution audit available when operator pricing configuration is invalid", () => {
  const record = createAuditRecord({
    result: { status: "completed", model: "model-a", usage: { input_tokens: 100 } },
    environment: {},
    pricing: { model: "model-a", rates: { input_tokens: -1 } },
    startedAt: 1000,
    finishedAt: 1100,
  });
  assert.equal(record.status, "completed");
  assert.equal("estimatedCost" in record, false);
});
