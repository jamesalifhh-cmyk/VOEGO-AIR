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
