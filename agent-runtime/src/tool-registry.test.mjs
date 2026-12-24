import test from "node:test";
import assert from "node:assert/strict";
import { createToolRegistry } from "./tool-registry.mjs";

function createMockClient(overrides = {}) {
  return {
    getRepository: async () => ({ fullName: "owner/repo", defaultBranch: "main" }),
    listOpenPullRequests: async ({ perPage }) => [{ number: perPage, draft: true }],
    listOpenIssues: async ({ perPage }) => [{ number: perPage, title: "Issue" }],
    getIssue: async (issueNumber) => ({ number: issueNumber, title: "Issue", body: "issue body", state: "open" }),
    ...overrides,
  };
}

test("exposes the registered GitHub read tools and proposal-review capability", () => {
  const registry = createToolRegistry({ githubReadClient: createMockClient() });
  const tools = registry.listTools();
  assert.deepEqual(tools.map((tool) => tool.name), [
    "github_get_repository",
    "github_list_open_pull_requests",
    "github_list_open_issues",
    "github_review_change_proposal",
    "github_get_issue",
  ]);
  assert.ok(tools.every((tool) => tool.input_schema.additionalProperties === false));
});

test("executes repository metadata through the read-only adapter", async () => {
  const registry = createToolRegistry({ githubReadClient: createMockClient() });
  const result = await registry.execute("github_get_repository");
  assert.equal(result.status, "success");
  assert.equal(result.data.defaultBranch, "main");
});

test("bounds list sizes and rejects unknown input fields", async () => {
  const registry = createToolRegistry({ githubReadClient: createMockClient() });
  const result = await registry.execute("github_list_open_pull_requests", { perPage: 20 });
  assert.equal(result.data[0].number, 20);
  await assert.rejects(registry.execute("github_list_open_issues", { perPage: 21 }), /between 1 and 20/);
  await assert.rejects(registry.execute("github_list_open_issues", { perPage: 5, query: "anything" }), /Unsupported tool input field/);
});

test("reads one issue and bounds untrusted issue body content", async () => {
  const registry = createToolRegistry({
    githubReadClient: createMockClient({ getIssue: async (issueNumber) => ({ number: issueNumber, body: "x".repeat(6000) }) }),
  });
  const result = await registry.execute("github_get_issue", { issueNumber: 8 });
  assert.equal(result.data.number, 8);
  assert.equal(result.data.body.length, 5000);
  assert.equal(result.data.bodyTruncated, true);
});

test("rejects invalid issue numbers and unknown tools", async () => {
  const registry = createToolRegistry({ githubReadClient: createMockClient() });
  await assert.rejects(registry.execute("github_get_issue", { issueNumber: 0 }), /positive integer/);
  await assert.rejects(registry.execute("github_delete_repository", {}), /Unknown tool/);
});

test("rejects tool input that is not a JSON object", async () => {
  const registry = createToolRegistry({ githubReadClient: createMockClient() });
  await assert.rejects(registry.execute("github_get_repository", []), /JSON object/);
});

test("projects issue results onto an explicit safe field allowlist", async () => {
  const registry = createToolRegistry({
    githubReadClient: createMockClient({
      getIssue: async () => ({
        number: 4,
        title: "Issue",
        body: "Safe body",
        state: "open",
        url: "https://github.com/owner/repo/issues/4",
        isPullRequest: false,
        privateToken: "must-not-escape",
        internalMetadata: { secret: true },
      }),
    }),
  });
  const result = await registry.execute("github_get_issue", { issueNumber: 4 });
  assert.equal(result.data.number, 4);
  assert.equal(result.data.body, "Safe body");
  assert.equal("privateToken" in result.data, false);
  assert.equal("internalMetadata" in result.data, false);
});

test("normalizes undefined tool results to bounded JSON null", async () => {
  const registry = createToolRegistry({ githubReadClient: createMockClient({ getRepository: async () => undefined }) });
  const result = await registry.execute("github_get_repository");
  assert.equal(result.status, "success");
  assert.equal(result.data, null);
});

test("filters the tool catalog and denies execution outside its allowlist", async () => {
  const registry = createToolRegistry({
    githubReadClient: createMockClient(),
    allowedTools: ["github_get_repository"],
  });
  assert.deepEqual(registry.listTools().map((tool) => tool.name), ["github_get_repository"]);
  await assert.rejects(registry.execute("github_get_issue", { issueNumber: 1 }), /Unknown tool/);
});

test("rejects invalid or duplicate department tool allowlists", () => {
  assert.throws(() => createToolRegistry({ githubReadClient: createMockClient(), allowedTools: ["github_get_repository", "github_get_repository"] }), /unique registered tool names/);
  assert.throws(() => createToolRegistry({ githubReadClient: createMockClient(), allowedTools: ["github_write_file"] }), /unique registered tool names/);
});

test("forwards cancellation context to the GitHub read client", async () => {
  const controller = new AbortController();
  let receivedSignal;
  const registry = createToolRegistry({
    githubReadClient: createMockClient({
      getRepository: async ({ signal } = {}) => {
        receivedSignal = signal;
        return { fullName: "owner/repo", defaultBranch: "main" };
      },
    }),
  });
  await registry.execute("github_get_repository", {}, { signal: controller.signal });
  assert.equal(receivedSignal, controller.signal);
});

test("reviews engineering change proposals without granting write access", async () => {
  const registry = createToolRegistry({ githubReadClient: createMockClient(), allowedTools: ["github_review_change_proposal"] });
  const tools = registry.listTools();
  assert.deepEqual(tools.map((tool) => tool.name), ["github_review_change_proposal"]);
  const result = await registry.execute("github_review_change_proposal", {
    title: "Add cancellation handling",
    summary: "Propose a bounded implementation and regression test.",
    changes: [
      { path: "agent-runtime/src/cancel.mjs", content: "export const cancelled = true;" },
      { path: "agent-runtime/src/cancel.test.mjs", content: "test placeholder" },
    ],
  });
  assert.equal(result.data.status, "review_required");
  assert.equal(result.data.writesPerformed, false);
  assert.equal(result.data.approvalRequiredForWrites, true);
  assert.equal(JSON.stringify(result).includes("export const cancelled"), false);
});

test("denies proposal review when the department allowlist does not include it", async () => {
  const registry = createToolRegistry({ githubReadClient: createMockClient(), allowedTools: ["github_get_repository"] });
  await assert.rejects(registry.execute("github_review_change_proposal", {}), /Unknown tool/);
});


test("captures validated proposal content only through an explicit callback", async () => {
  let captured;
  const registry = createToolRegistry({
    githubReadClient: createMockClient(),
    allowedTools: ["github_review_change_proposal"],
    onChangeProposal: (proposal, review) => {
      captured = { proposal, review };
    },
  });
  const input = {
    title: "Capture safe proposal",
    summary: "A valid proposal for the engineering executor.",
    changes: [
      { path: "agent-runtime/src/capture.mjs", content: "export const capture = true;" },
      { path: "agent-runtime/src/capture.test.mjs", content: "test placeholder" },
    ],
  };
  const result = await registry.execute("github_review_change_proposal", input);
  assert.equal(captured.proposal.title, input.title);
  assert.equal(captured.proposal.changes[0].content, input.changes[0].content);
  assert.equal(captured.review.status, "review_required");
  assert.equal(result.data.writesPerformed, false);
});
