import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubChangeClient } from "./github-write.mjs";

function response(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

test("write methods require explicit human approval", async () => {
  const client = createGitHubChangeClient({ token: "test-token", repository: "owner/repo", fetchImpl: async () => response(200, {}) });
  await assert.rejects(() => client.createTaskBranch({ branch: "agent/task-demo" }), { name: "ApprovalRequiredError" });
  await assert.rejects(() => client.writeAgentFile({ path: "agent-runtime/a.txt", content: "ok", branch: "agent/task-demo" }), { name: "ApprovalRequiredError" });
  await assert.rejects(() => client.openDraftPullRequest({ branch: "agent/task-demo", title: "Feature test" }), { name: "ApprovalRequiredError" });
});

test("branch creation uses only main as base", async () => {
  const calls = [];
  const client = createGitHubChangeClient({
    token: "test-token", repository: "owner/repo",
    fetchImpl: async (url, init = {}) => {
      calls.push({ url, init });
      return init.method === "POST" ? response(201, {}) : response(200, { object: { sha: "base-sha" } });
    },
  });
  const result = await client.createTaskBranch({ branch: "agent/task-safe-change", humanApproved: true });
  assert.equal(result.baseBranch, "main");
  assert.equal(calls[1].init.method, "POST");
  assert.deepEqual(JSON.parse(calls[1].init.body), { ref: "refs/heads/agent/task-safe-change", sha: "base-sha" });
});

test("file writes reject paths outside agent-runtime and credential patterns", async () => {
  const client = createGitHubChangeClient({ token: "test-token", repository: "owner/repo", fetchImpl: async () => response(201, { commit: { sha: "commit" } }) });
  await assert.rejects(() => client.writeAgentFile({ path: ".github/workflows/pwn.yml", content: "safe", branch: "agent/task-demo", message: "Add file", humanApproved: true }), /Only normalized file paths/);
  await assert.rejects(() => client.writeAgentFile({ path: "agent-runtime//nested.txt", content: "safe", branch: "agent/task-demo", message: "Add file", humanApproved: true }), /Only normalized file paths/);
  await assert.rejects(() => client.writeAgentFile({ path: "agent-runtime/%2e%2e/escape.txt", content: "safe", branch: "agent/task-demo", message: "Add file", humanApproved: true }), /Only normalized file paths/);
  await assert.rejects(() => client.writeAgentFile({ path: "agent-runtime/../escape.txt", content: "safe", branch: "agent/task-demo", message: "Add file", humanApproved: true }), /Only normalized file paths/);
  await assert.rejects(() => client.writeAgentFile({ path: "agent-runtime/leak.txt", content: "sk-ant-abcdefghijklmnopqrstuvwxyz012345", branch: "agent/task-demo", message: "Add file", humanApproved: true }), /credential detected/);
});

test("file write creates a missing file only after a real HTTP 404", async () => {
  const calls = [];
  const client = createGitHubChangeClient({
    token: "test-token", repository: "owner/repo",
    fetchImpl: async (url, init = {}) => {
      calls.push({ url, init });
      if (!init.method || init.method === "GET") return response(404, {});
      return response(201, { commit: { sha: "new-commit" } });
    },
  });
  const result = await client.writeAgentFile({ path: "agent-runtime/notes.md", content: "safe content", branch: "agent/task-docs", message: "Add runtime notes", humanApproved: true });
  assert.equal(result.commitSha, "new-commit");
  assert.equal(JSON.parse(calls[1].init.body).branch, "agent/task-docs");
  assert.equal("sha" in JSON.parse(calls[1].init.body), false);
});

test("file write updates an existing file using its blob SHA", async () => {
  const calls = [];
  const client = createGitHubChangeClient({
    token: "test-token", repository: "owner/repo",
    fetchImpl: async (url, init = {}) => {
      calls.push({ url, init });
      if (!init.method || init.method === "GET") return response(200, { sha: "existing-blob-sha" });
      return response(200, { commit: { sha: "updated-commit" } });
    },
  });
  const result = await client.writeAgentFile({ path: "agent-runtime/notes.md", content: "updated content", branch: "agent/task-docs", message: "Update runtime notes", humanApproved: true });
  assert.equal(result.commitSha, "updated-commit");
  assert.equal(JSON.parse(calls[1].init.body).sha, "existing-blob-sha");
});

test("file write does not treat non-404 API errors as missing files", async () => {
  const client = createGitHubChangeClient({
    token: "test-token", repository: "owner/repo",
    fetchImpl: async () => response(403, {}),
  });
  await assert.rejects(
    () => client.writeAgentFile({ path: "agent-runtime/notes.md", content: "safe", branch: "agent/task-docs", message: "Add runtime notes", humanApproved: true }),
    { status: 403 },
  );
});

test("pull requests are always draft and target main", async () => {
  let payload;
  const client = createGitHubChangeClient({
    token: "test-token", repository: "owner/repo",
    fetchImpl: async (_url, init = {}) => {
      payload = JSON.parse(init.body);
      return response(201, { number: 42, html_url: "https://github.com/owner/repo/pull/42", draft: true, base: { ref: "main" }, head: { ref: "agent/task-docs" } });
    },
  });
  const result = await client.openDraftPullRequest({ branch: "agent/task-docs", title: "Add safe task workflow", humanApproved: true });
  assert.equal(result.number, 42);
  assert.equal(payload.base, "main");
  assert.equal(payload.draft, true);
});

test("GitHub requests carry a bounded timeout signal and propagate cancellation", async () => {
  const controller = new AbortController();
  let receivedSignal;
  const client = createGitHubChangeClient({
    token: "test-token",
    repository: "owner/repo",
    timeoutMs: 2_000,
    fetchImpl: async (_url, init = {}) => {
      receivedSignal = init.signal;
      if (init.signal.aborted) throw new DOMException("Aborted", "AbortError");
      return response(200, { object: { sha: "base-sha" } });
    },
  });
  controller.abort();
  await assert.rejects(
    () => client.createTaskBranch({ branch: "agent/task-cancelled", humanApproved: true, signal: controller.signal }),
    { name: "AbortError" },
  );
  assert.equal(receivedSignal.aborted, true);
});

test("GitHub request timeout configuration is strictly bounded", () => {
  assert.throws(() => createGitHubChangeClient({ token: "x", repository: "owner/repo", timeoutMs: 999, fetchImpl: async () => response(200, {}) }), /between 1000 and 30000/);
  assert.throws(() => createGitHubChangeClient({ token: "x", repository: "owner/repo", timeoutMs: 30_001, fetchImpl: async () => response(200, {}) }), /between 1000 and 30000/);
});

test("GitHub request timeout aborts a stalled API call", async () => {
  const client = createGitHubChangeClient({
    token: "test-token",
    repository: "owner/repo",
    timeoutMs: 1_000,
    fetchImpl: async (_url, init = {}) => new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new DOMException("Timed out", "AbortError")), { once: true });
    }),
  });
  await assert.rejects(
    () => client.createTaskBranch({ branch: "agent/task-timeout", humanApproved: true }),
    { name: "AbortError" },
  );
});
