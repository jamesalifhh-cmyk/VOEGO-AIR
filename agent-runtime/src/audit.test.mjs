import test from "node:test";
import assert from "node:assert/strict";
import { aggregateAuditRecords, classifyExecutionRecovery, createAuditRecord, formatAuditSummary, formatExecutionRecoveryReport, inspectExecutionHistory, readExecutionJournal, writeExecutionJournal, writeGitHubAuditSummary } from "./audit.mjs";

test("creates a bounded audit record without task or response payloads", () => {
  const record = createAuditRecord({
    result: {
      status: "completed",
      department: "engineering",
      specialistId: "systems_architect",
      steps: [{ department: "research", specialistId: "source_verifier", task: "PRIVATE TASK" }],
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
  assert.deepEqual(record.specialists, [
    { department: "engineering", specialistId: "systems_architect" },
    { department: "research", specialistId: "source_verifier" },
  ]);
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


import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("writes start and finish journal events without task, output, or credentials", async () => {
  const directory = await mkdtemp(join(tmpdir(), "voego-agent-journal-"));
  try {
    const record = createAuditRecord({
      result: {
        status: "completed",
        department: "marketing",
        specialistId: "copywriter",
        model: "mock-model",
        usage: { input_tokens: 12, output_tokens: 7, api_key: "must-not-persist" },
        task: "PRIVATE TASK",
        result: "PRIVATE RESPONSE",
      },
      environment: { GITHUB_RUN_ID: "9988", GITHUB_RUN_ATTEMPT: "1" },
      startedAt: 1000,
      finishedAt: 1400,
    });
    const path = await writeExecutionJournal(record, { event: "started", directory });
    await writeExecutionJournal(record, { event: "finished", directory });
    const lines = (await readFile(path, "utf8")).trim().split(String.fromCharCode(10)).map((line) => JSON.parse(line));
    assert.deepEqual(lines.map((entry) => entry.event), ["started", "finished"]);
    assert.equal(lines[0].record.executionId, "9988.1");
    const serialized = JSON.stringify(lines);
    assert.doesNotMatch(serialized, /PRIVATE TASK|PRIVATE RESPONSE|must-not-persist|api_key/);
    assert.deepEqual(lines[1].record.usage, { input_tokens: 12, output_tokens: 7 });
    assert.deepEqual(lines[1].record.specialists, [{ department: "marketing", specialistId: "copywriter" }]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("journal rejects unsafe identifiers and unsupported event names", async () => {
  const directory = await mkdtemp(join(tmpdir(), "voego-agent-journal-"));
  try {
    await assert.rejects(
      writeExecutionJournal({ executionId: "../escape", status: "completed" }, { event: "finished", directory }),
      /safe execution identifier/,
    );
    await assert.rejects(
      writeExecutionJournal({ executionId: "safe-run", status: "completed" }, { event: "resume", directory }),
      /started or finished/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("aggregates token usage, statuses, duration and only explicit cost estimates", () => {
  const records = [
    createAuditRecord({
      result: {
        status: "completed", model: "model-a",
        usage: { input_tokens: 100, output_tokens: 50 },
      },
      environment: { GITHUB_RUN_ID: "run-a", GITHUB_RUN_ATTEMPT: "1" },
      pricing: { model: "model-a", rates: { input_tokens: 2, output_tokens: 4 } },
      startedAt: 1000, finishedAt: 1500,
    }),
    createAuditRecord({
      result: { status: "failed", usage: { input_tokens: 20 } },
      environment: { GITHUB_RUN_ID: "run-b", GITHUB_RUN_ATTEMPT: "1" },
      startedAt: 2000, finishedAt: 2250,
    }),
  ];
  const summary = aggregateAuditRecords(records);
  assert.equal(summary.totalExecutions, 2);
  assert.deepEqual(summary.byStatus, { completed: 1, failed: 1 });
  assert.deepEqual(summary.usage, {
    input_tokens: 120, output_tokens: 50,
    cache_creation_input_tokens: 0, cache_read_input_tokens: 0,
  });
  assert.equal(summary.pricedExecutions, 1);
  assert.equal(summary.unpricedExecutions, 1);
  assert.equal(summary.totalDurationMs, 750);
  assert.equal(summary.estimatedCostUsd, 0.0004);
});

test("history aggregation rejects oversized or malformed inputs", () => {
  assert.throws(() => aggregateAuditRecords(null), /at most 10000/);
  assert.throws(() => aggregateAuditRecords([{ executionId: "../bad" }]), /safe execution identifier/);
});


test("ledger collapses started and finished journal events into one execution", () => {
  const started = createAuditRecord({
    result: { status: "running" },
    environment: { GITHUB_RUN_ID: "journal-run", GITHUB_RUN_ATTEMPT: "1" },
    startedAt: 1000, finishedAt: 1000,
  });
  const finished = createAuditRecord({
    result: { status: "completed", usage: { input_tokens: 20 } },
    environment: { GITHUB_RUN_ID: "journal-run", GITHUB_RUN_ATTEMPT: "1" },
    executionId: started.executionId,
    startedAt: 1000, finishedAt: 1500,
  });
  const summary = aggregateAuditRecords([
    { event: "started", record: started },
    { event: "finished", record: finished },
  ]);
  assert.equal(summary.totalExecutions, 1);
  assert.deepEqual(summary.byStatus, { completed: 1 });
  assert.equal(summary.usage.input_tokens, 20);
  assert.equal(summary.totalDurationMs, 500);
});

test("ledger retains interrupted runs that have a start event but no finish event", () => {
  const started = createAuditRecord({
    result: { status: "running" },
    environment: { GITHUB_RUN_ID: "interrupted-run", GITHUB_RUN_ATTEMPT: "1" },
    startedAt: 1000, finishedAt: 1000,
  });
  const summary = aggregateAuditRecords([{ event: "started", record: started }]);
  assert.equal(summary.totalExecutions, 1);
  assert.deepEqual(summary.byStatus, { running: 1 });
});


test("journal reader validates bounded JSONL envelopes and recovery identifies unfinished runs", async () => {
  const started = createAuditRecord({
    result: { status: "running", department: "marketing" },
    environment: { GITHUB_RUN_ID: "recovery-run", GITHUB_RUN_ATTEMPT: "1" },
    startedAt: 1000, finishedAt: 1000,
  });
  const finished = createAuditRecord({
    result: { status: "completed", department: "finance" },
    environment: { GITHUB_RUN_ID: "recovery-run", GITHUB_RUN_ATTEMPT: "1" },
    executionId: started.executionId,
    startedAt: 1000, finishedAt: 2000,
  });
  const contents = [
    JSON.stringify({ event: "started", recordedAt: "2026-12-23T10:00:00.000Z", record: started }),
    JSON.stringify({ event: "finished", recordedAt: "2026-12-23T10:00:01.000Z", record: finished }),
    JSON.stringify({ event: "started", recordedAt: "2026-12-23T10:02:00.000Z", record: createAuditRecord({
      result: { status: "running", department: "engineering" },
      environment: { GITHUB_RUN_ID: "recovery-run-2", GITHUB_RUN_ATTEMPT: "1" },
      startedAt: 3000, finishedAt: 3000,
    }) }),
  ].join("\n");
  const entries = await readExecutionJournal(".agent-history/recovery.jsonl", { read: async () => contents });
  const recovery = classifyExecutionRecovery(entries);
  assert.equal(recovery.totalExecutions, 2);
  assert.equal(recovery.completedExecutions, 1);
  assert.equal(recovery.interruptedExecutions, 1);
  assert.equal(recovery.automaticReplay, false);
  assert.equal(recovery.interrupted[0].status, "interrupted_needs_review");
  assert.equal(recovery.interrupted[0].recoveryAction, "human_review_before_manual_rerun");
  const report = formatExecutionRecoveryReport(recovery);
  assert.match(report, /Automatic replay: disabled/);
  assert.match(report, /recovery-run-2\.1/);
  assert.doesNotMatch(report, /PRIVATE TASK|PRIVATE OUTPUT|secret-token/i);
});

test("journal reader rejects malformed JSON, unsupported events and oversized content", async () => {
  await assert.rejects(readExecutionJournal("history.jsonl", { read: async () => "{bad}\n" }), /malformed JSON/);
  await assert.rejects(readExecutionJournal("history.jsonl", { read: async () => JSON.stringify({
    event: "deleted", recordedAt: "2026-12-23T10:00:00.000Z", record: {},
  }) }), /invalid event envelope/);
  await assert.rejects(readExecutionJournal("history.jsonl", { read: async () => "x".repeat(10_000_001) }), /10 MB/);
});

test("recovery report escapes untrusted identifiers by rejecting unsafe identifiers", () => {
  const report = {
    totalExecutions: 1,
    interruptedExecutions: 1,
    interrupted: [{ executionId: "| injected |", startedAt: "not a date", departments: ["marketing"] }],
  };
  const rendered = formatExecutionRecoveryReport(report);
  assert.doesNotMatch(rendered, /\| injected \|/);
  assert.match(rendered, /invalid-id/);
});


test("history inspection accepts a safe filename and rejects path traversal", async () => {
  const record = createAuditRecord({
    result: { status: "running", department: "operations" },
    environment: { GITHUB_RUN_ID: "inspect-run", GITHUB_RUN_ATTEMPT: "1" },
    startedAt: 1000, finishedAt: 1000,
  });
  let requestedPath;
  const result = await inspectExecutionHistory("inspect-run.1.jsonl", {
    directory: ".agent-history",
    read: async (path) => {
      requestedPath = path;
      return JSON.stringify({ event: "started", recordedAt: "2026-12-23T10:00:00.000Z", record }) + "\n";
    },
  });
  assert.equal(requestedPath, ".agent-history/inspect-run.1.jsonl");
  assert.equal(result.recovery.interruptedExecutions, 1);
  assert.equal(result.ledger.totalExecutions, 1);
  assert.equal(result.ledger.estimatedCostUsd, null);
  assert.match(result.markdown, /Estimated model cost \(USD\): not configured/);
  assert.match(result.markdown, /inspect-run\.1/);
  await assert.rejects(inspectExecutionHistory("../outside.jsonl"), /JSONL filename/);
  await assert.rejects(inspectExecutionHistory("nested/history.jsonl"), /JSONL filename/);
});


test("audit summary validates specialist identifiers and never renders untrusted metadata", () => {
  const summary = formatAuditSummary({
    executionId: "run-3",
    status: "completed",
    departments: ["engineering"],
    specialists: [
      { department: "engineering", specialistId: "frontend_engineer" },
      { department: "engineering", specialistId: "copywriter" },
      { department: "legal", specialistId: "bad|injected" },
      { department: "unknown", specialistId: "source_verifier" },
      { department: "engineering", specialistId: "frontend_engineer" },
    ],
    startedAt: "2026-12-23T10:00:00.000Z",
    finishedAt: "2026-12-23T10:00:01.000Z",
    durationMs: 1000,
  });
  assert.match(summary, /\\| Especialistas \\| engineering:frontend_engineer \\|/);
  assert.doesNotMatch(summary, /bad\|injected|unknown:source_verifier|engineering:copywriter/);
});
