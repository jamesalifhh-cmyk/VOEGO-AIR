import test from "node:test";
import assert from "node:assert/strict";
import { executeEngineeringProposal } from "./engineering-executor.mjs";

function createClient(calls) {
  return {
    async createTaskBranch(input) {
      calls.push({ action: "branch", input });
      return { branch: input.branch, baseSha: "main-sha" };
    },
    async writeAgentFile(input) {
      calls.push({ action: "write", input });
      return { path: input.path, commitSha: `commit-${calls.length}` };
    },
    async openDraftPullRequest(input) {
      calls.push({ action: "pull", input });
      return { number: 42, url: "https://github.com/owner/repo/pull/42", draft: true, base: "main", head: input.branch };
    },
  };
}

const proposal = {
  title: "Add safe cancellation handling",
  summary: "Add a bounded cancellation helper and matching tests.",
  changes: [
    { path: "agent-runtime/src/cancellation.mjs", content: "export const cancelled = true;\n" },
    { path: "agent-runtime/src/cancellation.test.mjs", content: "import test from 'node:test';\ntest('cancellation', () => {});\n" },
  ],
};

test("requires explicit human approval before any GitHub request", async () => {
  const calls = [];
  await assert.rejects(
    () => executeEngineeringProposal({ proposal, githubWriteClient: createClient(calls), runId: "test-123" }),
    { name: "ApprovalRequiredError" },
  );
  assert.equal(calls.length, 0);
});

test("creates an isolated branch, writes validated files and opens a draft PR", async () => {
  const calls = [];
  const result = await executeEngineeringProposal({
    proposal,
    githubWriteClient: createClient(calls),
    humanApproved: true,
    runId: "test-123",
  });
  assert.equal(result.status, "review_required");
  assert.equal(result.branch, "agent/task-add-safe-cancellation-handling-test123");
  assert.equal(result.baseSha, "main-sha");
  assert.equal(result.fileCount, 2);
  assert.equal(result.writesPerformed, true);
  assert.equal(result.pullRequestCreated, true);
  assert.deepEqual(calls.map((call) => call.action), ["branch", "write", "write", "pull"]);
  assert.equal(calls[0].input.baseBranch, "main");
  assert.equal(calls[1].input.humanApproved, true);
  assert.equal(calls[2].input.humanApproved, true);
  assert.equal(calls[3].input.humanApproved, true);
  assert.equal(calls[3].input.title.startsWith("[VOEGO Agent]"), true);
  assert.equal(calls[3].input.body.includes("Proposta gerada"), true);
  assert.equal(calls[3].input.body.includes("Nenhuma publicação"), true);
});

test("rejects invalid proposals before creating a branch", async () => {
  const calls = [];
  const invalid = {
    ...proposal,
    changes: [{ path: ".github/workflows/pwn.yml", content: "malicious" }],
  };
  await assert.rejects(
    () => executeEngineeringProposal({ proposal: invalid, githubWriteClient: createClient(calls), humanApproved: true, runId: "test-123" }),
    /normalized/,
  );
  assert.equal(calls.length, 0);
});

test("stops after cancellation and never opens a draft PR", async () => {
  const calls = [];
  const controller = new AbortController();
  const client = createClient(calls);
  client.writeAgentFile = async (input) => {
    calls.push({ action: "write", input });
    controller.abort();
    return { path: input.path, commitSha: "partial-commit" };
  };
  const result = await executeEngineeringProposal({
    proposal,
    githubWriteClient: client,
    humanApproved: true,
    runId: "test-123",
    signal: controller.signal,
  });
  assert.equal(result.status, "cancelled");
  assert.equal(result.pullRequestCreated, false);
  assert.deepEqual(calls.map((call) => call.action), ["branch", "write"]);
});

test("escapes untrusted proposal summary before adding it to a pull request", async () => {
  const calls = [];
  const unsafe = {
    ...proposal,
    summary: "<script>alert(1)</script> [click](https://example.invalid) | `code`",
  };
  await executeEngineeringProposal({
    proposal: unsafe,
    githubWriteClient: createClient(calls),
    humanApproved: true,
    runId: "test-123",
  });
  const body = calls.at(-1).input.body;
  assert.equal(body.includes("<script>"), false);
  assert.equal(body.includes("[click]"), false);
  assert.equal(body.includes("|"), false);
});



test("does not open a draft PR when cancellation arrives during the final file write", async () => {
  const calls = [];
  const controller = new AbortController();
  const client = createClient(calls);
  client.writeAgentFile = async (input) => {
    calls.push({ action: "write", input });
    controller.abort();
    return { path: input.path, commitSha: "final-partial-commit" };
  };
  const result = await executeEngineeringProposal({
    proposal: {
      ...proposal,
      changes: [{ path: "agent-runtime/src/final-write.mjs", content: "export const finalWrite = true;\n" }],
    },
    githubWriteClient: client,
    humanApproved: true,
    runId: "cancel-final",
    signal: controller.signal,
  });
  assert.equal(result.status, "cancelled");
  assert.equal(result.writesPerformed, true);
  assert.equal(result.pullRequestCreated, false);
  assert.deepEqual(calls.map((call) => call.action), ["branch", "write"]);
});
