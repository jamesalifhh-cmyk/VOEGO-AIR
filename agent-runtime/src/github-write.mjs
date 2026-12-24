const API_BASE = "https://api.github.com";
const API_VERSION = "2022-11-28";
const MAX_FILE_BYTES = 64 * 1024;
const ALLOWED_PATH_PREFIX = "agent-runtime/";

function validateRepository(repository) {
  if (typeof repository !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ||
      repository.split("/").some((part) => part === "." || part === "..")) {
    throw new TypeError("Repository must use the owner/name format.");
  }
  return repository;
}

function validateBranchName(branch) {
  if (typeof branch !== "string" || !/^agent\/task-[a-z0-9]+(?:-[a-z0-9]+){0,7}$/.test(branch)) {
    throw new TypeError("Branch must use the agent/task-<slug> format.");
  }
  return branch;
}

function requireApproval(humanApproved) {
  if (humanApproved !== true) {
    const error = new Error("Explicit human approval is required for this GitHub write.");
    error.name = "ApprovalRequiredError";
    throw error;
  }
}

function validatePath(path) {
  if (typeof path !== "string" || path.length > 240 || !path.startsWith(ALLOWED_PATH_PREFIX) ||
      path.includes("\\") || /[\u0000-\u001f\u007f?#%:]/.test(path) ||
      path.split("/").some((part) => part === "" || part === "." || part === ".." || !/^[A-Za-z0-9._-]+$/.test(part)) ||
      path.endsWith("/")) {
    throw new TypeError("Only normalized file paths inside agent-runtime/ may be changed.");
  }
  return path;
}

function validateContent(content) {
  if (typeof content !== "string" || Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) {
    throw new RangeError("File content must be text no larger than 64 KiB.");
  }
  const secretPatterns = [
    /sk-ant-[A-Za-z0-9_-]{20,}/i,
    /gh[pousr]_[A-Za-z0-9]{20,}/i,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  ];
  if (secretPatterns.some((pattern) => pattern.test(content))) {
    throw new Error("Potential credential detected; refusing to write this file.");
  }
  return content;
}

export function createGitHubChangeClient(options = {}) {
  const {
    token = process.env.GITHUB_TOKEN,
    repository = process.env.GITHUB_REPOSITORY,
    fetchImpl = globalThis.fetch,
    timeoutMs = 10_000,
  } = options;
  const repo = validateRepository(repository);
  if (typeof token !== "string" || token.trim() === "") throw new Error("GITHUB_TOKEN is not configured.");
  if (typeof fetchImpl !== "function") throw new TypeError("A Fetch-compatible implementation is required.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 30_000) {
    throw new RangeError("GitHub request timeout must be between 1000 and 30000 milliseconds.");
  }

  async function request(path, { method = "GET", body, signal } = {}) {
    if (signal !== undefined && !(signal instanceof AbortSignal)) throw new TypeError("signal must be an AbortSignal.");
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    const response = await fetchImpl(`${API_BASE}/repos/${repo}${path}`, {
      method,
      signal: requestSignal,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "x-github-api-version": API_VERSION,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const error = new Error(`GitHub write request failed with HTTP ${response.status}.`);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }

  return Object.freeze({
    async createTaskBranch({ branch, baseBranch = "main", humanApproved = false, signal } = {}) {
      requireApproval(humanApproved);
      const safeBranch = validateBranchName(branch);
      if (baseBranch !== "main") throw new Error("Task branches must be created from main.");
      const base = await request(`/git/ref/heads/${encodeURIComponent(baseBranch)}`, { signal });
      await request("/git/refs", {
        method: "POST",
        body: { ref: `refs/heads/${safeBranch}`, sha: base.object.sha },
        signal,
      });
      return { branch: safeBranch, baseBranch, baseSha: base.object.sha };
    },

    async writeAgentFile({ path, content, branch, message, humanApproved = false, signal } = {}) {
      requireApproval(humanApproved);
      const safePath = validatePath(path);
      const safeBranch = validateBranchName(branch);
      const safeContent = validateContent(content);
      if (typeof message !== "string" || message.trim().length < 5 || message.length > 120) {
        throw new TypeError("Commit message must contain 5 to 120 characters.");
      }
      const encodedPath = safePath.split("/").map(encodeURIComponent).join("/");
      let existingSha;
      try {
        const existing = await request(`/contents/${encodedPath}?ref=${encodeURIComponent(safeBranch)}`, { signal });
        existingSha = existing.sha;
      } catch (error) {
        if (error.status !== 404) throw error;
      }
      const result = await request(`/contents/${encodedPath}`, {
        method: "PUT",
        body: {
          message: message.trim(),
          content: Buffer.from(safeContent, "utf8").toString("base64"),
          branch: safeBranch,
          ...(existingSha ? { sha: existingSha } : {}),
        },
        signal,
      });
      return { path: safePath, branch: safeBranch, commitSha: result.commit.sha };
    },

    async openDraftPullRequest({ branch, title, body = "", humanApproved = false, signal } = {}) {
      requireApproval(humanApproved);
      const safeBranch = validateBranchName(branch);
      if (typeof title !== "string" || title.trim().length < 8 || title.length > 120) {
        throw new TypeError("Pull request title must contain 8 to 120 characters.");
      }
      if (typeof body !== "string" || body.length > 10000) {
        throw new RangeError("Pull request body must be no longer than 10000 characters.");
      }
      const result = await request("/pulls", {
        method: "POST",
        body: { title: title.trim(), head: safeBranch, base: "main", body, draft: true },
        signal,
      });
      return { number: result.number, url: result.html_url, draft: result.draft === true, base: result.base.ref, head: result.head.ref };
    },
  });
}
