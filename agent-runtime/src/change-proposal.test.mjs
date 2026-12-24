import test from "node:test";
import assert from "node:assert/strict";
import { reviewChangeProposal } from "./change-proposal.mjs";

test("reviews bounded engineering proposals without performing writes", () => {
  const result = reviewChangeProposal({
    title: "Add cancellation coverage",
    summary: "Add a safe test for request cancellation.",
    changes: [
      { path: "agent-runtime/src/example.mjs", content: "export const example = true;\n" },
      { path: "agent-runtime/src/example.test.mjs", content: "import test from 'node:test';\ntest('example', () => {});\n" },
    ],
  });
  assert.equal(result.status, "review_required");
  assert.equal(result.fileCount, 2);
  assert.equal(result.writesPerformed, false);
  assert.equal(result.approvalRequiredForWrites, true);
  assert.deepEqual(result.files.map((file) => file.path), [
    "agent-runtime/src/example.mjs",
    "agent-runtime/src/example.test.mjs",
  ]);
  assert.equal(JSON.stringify(result).includes("export const example"), false);
});

test("rejects paths outside the Agent source and documentation folders", () => {
  for (const path of [
    ".github/workflows/agent-task.yml",
    "agent-runtime/README.md",
    "agent-runtime/src/../outside.mjs",
    "agent-runtime/src\\outside.mjs",
    "agent-runtime/docs/run.sh",
    "agent-runtime/src/secrets.json",
    "agent-runtime/src/.env.mjs",
    "agent-runtime/src/.env.production.mjs",
    "agent-runtime/src/.envrc.mjs",
    "agent-runtime/src/credentials.mjs",
    "agent-runtime/src/secret-config.mjs",
    "agent-runtime/src/app-credentials.mjs",
    "agent-runtime/src/private_key_helper.mjs",
    "agent-runtime/docs/private-keys.mjs",
  ]) {
    assert.throws(() => reviewChangeProposal({
      title: "Invalid path proposal",
      summary: "This must be rejected.",
      changes: [{ path, content: "safe text" }],
    }), /normalized/);
  }
});

test("rejects duplicate paths, oversized proposals and unknown file fields", () => {
  const base = { title: "Validate proposal bounds", summary: "Test strict input validation." };
  assert.throws(() => reviewChangeProposal({ ...base, changes: [
    { path: "agent-runtime/src/a.mjs", content: "a" },
    { path: "agent-runtime/src/a.mjs", content: "b" },
  ] }), /duplicate/);
  assert.throws(() => reviewChangeProposal({ ...base, changes: [
    { path: "agent-runtime/src/a.mjs", content: "a", executable: true },
  ] }), /only path and content/);
  assert.throws(() => reviewChangeProposal({ ...base, changes: [
    { path: "agent-runtime/src/a.mjs", content: "x".repeat(32 * 1024 + 1) },
  ] }), /32 KiB/);
  assert.throws(() => reviewChangeProposal({ ...base, changes: Array.from({ length: 7 }, (_, i) => ({
    path: `agent-runtime/src/file${i}.mjs`, content: "x",
  })) }), /between 1 and 6/);
});

test("rejects common credentials without echoing proposed content", () => {
  const secret = "sk-ant-abcdefghijklmnopqrstuvwxyz0123456789";
  assert.throws(() => reviewChangeProposal({
    title: "Leaked key",
    summary: "Must never expose the secret.",
    changes: [{ path: "agent-runtime/src/config.mjs", content: `export const key = "${secret}";` }],
  }), /credential detected/);
});

test("requires matching tests for source changes and flags risky code for review", () => {
  const result = reviewChangeProposal({
    title: "Review risky source change",
    summary: "This proposal includes a risky operation and no test.",
    changes: [{ path: "agent-runtime/src/runtime.mjs", content: "export const run = () => eval('1 + 1');\n" }],
  });
  assert.equal(result.status, "review_required");
  assert.equal(result.writesPerformed, false);
  assert.equal(result.warnings.length, 2);
  assert.match(result.warnings.join(" "), /sem teste correspondente/);
  assert.match(result.warnings.join(" "), /execução dinâmica/);
});
test("rejects credentials in proposal metadata as well as file contents", () => {
  const secret = "github_pat_abcdefghijklmnopqrstuvwxyz0123456789";
  assert.throws(() => reviewChangeProposal({
    title: "Review " + secret,
    summary: "A safe-looking summary.",
    changes: [{ path: "agent-runtime/src/example.mjs", content: "export const safe = true;" }],
  }), /credential detected/);
  assert.throws(() => reviewChangeProposal({
    title: "Safe title",
    summary: "Credential: Bearer abcdefghijklmnopqrstuvwxyz0123456789",
    changes: [{ path: "agent-runtime/src/example.mjs", content: "export const safe = true;" }],
  }), /credential detected/);
});
test("enforces the aggregate proposal byte limit and rejects non-module extensions", () => {
  assert.throws(() => reviewChangeProposal({
    title: "Oversized proposal",
    summary: "The combined payload must remain bounded.",
    changes: [
      { path: "agent-runtime/src/one.mjs", content: "a".repeat(22 * 1024) },
      { path: "agent-runtime/src/two.mjs", content: "b".repeat(22 * 1024) },
      { path: "agent-runtime/src/three.mjs", content: "c".repeat(22 * 1024) },
    ],
  }), /complete proposal is limited to 64 KiB/);
  assert.throws(() => reviewChangeProposal({
    title: "Unsupported extension",
    summary: "Only JavaScript modules are allowed.",
    changes: [{ path: "agent-runtime/src/example.js", content: "export const value = true;" }],
  }), /normalized/);
});


test("rejects additional provider tokens and unquoted credential assignments", () => {
  const secrets = [
    "AKIA1234567890ABCDEF",
    "AIza1234567890abcdefghijklmnopqrstuv",
    "xoxb-12345678901234567890-abcdefghijkl",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturevalue123456",
    "api_key=abcdefghijklmnopQRSTUVWX123456",
    "sk-proj-12345678901234567890123456789012",
    "sk-svcacct-12345678901234567890123456789012",
    "sk-12345678901234567890123456789012",
  ];
  for (const secret of secrets) {
    assert.throws(() => reviewChangeProposal({
      title: "Credential screening",
      summary: "Reject provider credentials in proposed source.",
      changes: [{ path: "agent-runtime/src/config.mjs", content: `export const credential = "${secret}";` }],
    }), /credential detected/);
  }
});


test("rejects prefixed environment variable names containing secret assignments", () => {
  for (const assignment of [
    "OPENAI_API_KEY = \"0123456789abcdefghijklmnop\"",
    "VOEGO_SUPABASE_SERVICE_ROLE_KEY: 'abcdefghijklmnopQRSTUV'",
    "MY_CLIENT_SECRET=abcdefghijklmnopQRSTUV",
  ]) {
    assert.throws(() => reviewChangeProposal({
      title: "Environment credential screening",
      summary: "Reject secrets stored in environment-style assignments.",
      changes: [{ path: "agent-runtime/src/config.mjs", content: `export const config = { ${assignment} };` }],
    }), /credential detected/);
  }
});
