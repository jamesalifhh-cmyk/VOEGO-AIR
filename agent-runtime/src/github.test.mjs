import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubReadClient } from "./github.mjs";

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  };
}

test("requires a repository and token", () => {
  assert.throws(() => createGitHubReadClient({ repository: "", token: "token" }), /owner\/name/);
  assert.throws(() => createGitHubReadClient({ repository: "owner/repo", token: "" }), /GITHUB_TOKEN/);
});

test("rejects invalid repository names", () => {
  assert.throws(() => createGitHubReadClient({ repository: "../repo", token: "token" }), /owner\/name/);
});

test("reads repository metadata with GET-only authenticated request", async () => {
  let captured;
  const client = createGitHubReadClient({
    repository: "owner/repo",
    token: "test-token",
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return response({ full_name: "owner/repo", default_branch: "main", visibility: "public", archived: false });
    },
  });
  const result = await client.getRepository();
  assert.equal(captured.url, "https://api.github.com/repos/owner/repo");
  assert.equal(captured.init.method, "GET");
  assert.equal(captured.init.headers.authorization, "Bearer test-token");
  assert.deepEqual(result, { fullName: "owner/repo", defaultBranch: "main", visibility: "public", archived: false });
});

test("lists open pull requests and returns a bounded safe projection", async () => {
  let capturedUrl;
  const client = createGitHubReadClient({
    repository: "owner/repo",
    token: "test-token",
    fetchImpl: async (url) => {
      capturedUrl = url;
      return response([{
        number: 12, title: "Improve site", state: "open", draft: true,
        head: { ref: "feature/site" }, base: { ref: "main" },
        html_url: "https://github.com/owner/repo/pull/12", updated_at: "2026-12-23T00:00:00Z",
        body: "unneeded field",
      }]);
    },
  });
  const result = await client.listOpenPullRequests({ perPage: 10 });
  assert.match(capturedUrl, /\/pulls\?state=open&per_page=10/);
  assert.deepEqual(result[0], {
    number: 12, title: "Improve site", state: "open", draft: true,
    head: "feature/site", base: "main",
    url: "https://github.com/owner/repo/pull/12", updatedAt: "2026-12-23T00:00:00Z",
  });
});

test("filters pull requests out of the open issue list", async () => {
  const client = createGitHubReadClient({
    repository: "owner/repo",
    token: "test-token",
    fetchImpl: async () => response([
      { number: 1, title: "Issue", state: "open", html_url: "https://github.com/owner/repo/issues/1", updated_at: "today" },
      { number: 2, title: "PR", state: "open", pull_request: { url: "api" } },
    ]),
  });
  const result = await client.listOpenIssues();
  assert.equal(result.length, 1);
  assert.equal(result[0].number, 1);
});

test("reads one issue and validates its number", async () => {
  const client = createGitHubReadClient({
    repository: "owner/repo",
    token: "test-token",
    fetchImpl: async () => response({ number: 7, title: "Question", body: null, state: "open", html_url: "https://github.com/owner/repo/issues/7" }),
  });
  assert.equal((await client.getIssue(7)).body, "");
  await assert.rejects(client.getIssue(0), /positive integer/);
});

test("does not expose GitHub response bodies or credentials in errors", async () => {
  const client = createGitHubReadClient({
    repository: "owner/repo",
    token: "secret-token",
    fetchImpl: async () => response({ message: "secret response detail" }, 403),
  });
  await assert.rejects(client.getRepository(), (error) => {
    assert.match(error.message, /HTTP 403/);
    assert.doesNotMatch(error.message, /secret response detail|secret-token/);
    return true;
  });
});

test("enforces GitHub API pagination bounds", async () => {
  const client = createGitHubReadClient({ repository: "owner/repo", token: "token", fetchImpl: async () => response([]) });
  await assert.rejects(client.listOpenIssues({ perPage: 101 }), /between 1 and 100/);
  await assert.rejects(client.listOpenPullRequests({ perPage: 0 }), /between 1 and 100/);
});

test("forwards caller cancellation signals to GitHub HTTP requests", async () => {
  const controller = new AbortController();
  let receivedSignal;
  const client = createGitHubReadClient({
    repository: "owner/repo",
    token: "test-token",
    fetchImpl: async (_url, init) => {
      receivedSignal = init.signal;
      return response({ full_name: "owner/repo", default_branch: "main", visibility: "public", archived: false });
    },
  });
  await client.getRepository({ signal: controller.signal });
  assert.equal(receivedSignal, controller.signal);
});

test("does not contact GitHub when its request signal is already aborted", async () => {
  const controller = new AbortController();
  controller.abort(new Error("Caller cancelled."));
  let called = false;
  const client = createGitHubReadClient({
    repository: "owner/repo",
    token: "test-token",
    fetchImpl: async () => { called = true; return response({}); },
  });
  await assert.rejects(client.getRepository({ signal: controller.signal }), /Caller cancelled/);
  assert.equal(called, false);
});
