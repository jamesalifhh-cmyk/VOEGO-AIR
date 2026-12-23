const API_BASE = "https://api.github.com";
const API_VERSION = "2022-11-28";

function validateRepository(repository) {
  if (typeof repository !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new TypeError("Repository must use the owner/name format.");
  }
  if (repository.split("/").some((part) => part === "." || part === "..")) {
    throw new TypeError("Repository must use the owner/name format.");
  }
  return repository;
}

function validatePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) throw new RangeError(`${label} must be a positive integer.`);
}

export function createGitHubReadClient(options = {}) {
  const {
    token = process.env.GITHUB_TOKEN,
    repository = process.env.GITHUB_REPOSITORY,
    fetchImpl = globalThis.fetch,
  } = options;

  const repo = validateRepository(repository);
  if (typeof token !== "string" || token.trim() === "") throw new Error("GITHUB_TOKEN is not configured.");
  if (typeof fetchImpl !== "function") throw new TypeError("A Fetch-compatible implementation is required.");

  async function getJson(path, { signal } = {}) {
    if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
    const response = await fetchImpl(`${API_BASE}/repos/${repo}${path}`, {
      method: "GET",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": API_VERSION,
      },
      signal,
    });

    if (!response.ok) {
      throw new Error(`GitHub read request failed with HTTP ${response.status}.`);
    }
    return response.json();
  }

  return Object.freeze({
    async getRepository({ signal } = {}) {
      const data = await getJson("", { signal });
      return {
        fullName: data.full_name,
        defaultBranch: data.default_branch,
        visibility: data.visibility,
        archived: data.archived === true,
      };
    },

    async listOpenPullRequests({ perPage = 20, signal } = {}) {
      if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) {
        throw new RangeError("perPage must be an integer between 1 and 100.");
      }
      const data = await getJson(`/pulls?state=open&per_page=${perPage}&sort=updated&direction=desc`, { signal });
      return data.map((item) => ({
        number: item.number,
        title: item.title,
        state: item.state,
        draft: item.draft === true,
        head: item.head?.ref || null,
        base: item.base?.ref || null,
        url: item.html_url,
        updatedAt: item.updated_at,
      }));
    },

    async listOpenIssues({ perPage = 20, signal } = {}) {
      if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) {
        throw new RangeError("perPage must be an integer between 1 and 100.");
      }
      const data = await getJson(`/issues?state=open&per_page=${perPage}&sort=updated&direction=desc`, { signal });
      return data.filter((item) => !item.pull_request).map((item) => ({
        number: item.number,
        title: item.title,
        state: item.state,
        url: item.html_url,
        updatedAt: item.updated_at,
      }));
    },

    async getIssue(issueNumber, { signal } = {}) {
      validatePositiveInteger(issueNumber, "issueNumber");
      const item = await getJson(`/issues/${issueNumber}`, { signal });
      return {
        number: item.number,
        title: item.title,
        body: item.body || "",
        state: item.state,
        url: item.html_url,
        isPullRequest: Boolean(item.pull_request),
      };
    },
  });
}
