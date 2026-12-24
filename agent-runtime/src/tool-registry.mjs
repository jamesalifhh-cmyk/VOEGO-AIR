import { reviewChangeProposal } from "./change-proposal.mjs";
import { assertActionAllowed } from "./policy.mjs";

const TOOL_DEFINITIONS = Object.freeze([
  Object.freeze({
    name: "github_get_repository",
    description: "Read basic metadata about the configured GitHub repository.",
    input_schema: Object.freeze({ type: "object", properties: Object.freeze({}), additionalProperties: false }),
    action: "read_repository",
  }),
  Object.freeze({
    name: "github_list_open_pull_requests",
    description: "List open pull requests with a bounded page size.",
    input_schema: Object.freeze({
      type: "object",
      properties: Object.freeze({ perPage: Object.freeze({ type: "integer", minimum: 1, maximum: 20 }) }),
      additionalProperties: false,
    }),
    action: "read_pull_request",
  }),
  Object.freeze({
    name: "github_list_open_issues",
    description: "List open issues, excluding pull requests, with a bounded page size.",
    input_schema: Object.freeze({
      type: "object",
      properties: Object.freeze({ perPage: Object.freeze({ type: "integer", minimum: 1, maximum: 20 }) }),
      additionalProperties: false,
    }),
    action: "read_issue",
  }),
  Object.freeze({
    name: "github_review_change_proposal",
    description: "Validate a bounded code-change proposal for human review. This tool never writes files, creates branches or opens pull requests.",
    input_schema: Object.freeze({
      type: "object",
      properties: Object.freeze({
        title: Object.freeze({ type: "string", minLength: 1, maxLength: 100 }),
        summary: Object.freeze({ type: "string", minLength: 1, maxLength: 2000 }),
        changes: Object.freeze({
          type: "array", minItems: 1, maxItems: 6,
          items: Object.freeze({
            type: "object",
            properties: Object.freeze({
              path: Object.freeze({ type: "string", maxLength: 180 }),
              content: Object.freeze({ type: "string", maxLength: 32768 }),
            }),
            required: Object.freeze(["path", "content"]),
            additionalProperties: false,
          }),
        }),
      }),
      required: Object.freeze(["title", "summary", "changes"]),
      additionalProperties: false,
    }),
    action: "draft",
  }),
  Object.freeze({
    name: "github_get_issue",
    description: "Read one issue by its positive issue number. The returned body is truncated to 5000 characters.",
    input_schema: Object.freeze({
      type: "object",
      properties: Object.freeze({ issueNumber: Object.freeze({ type: "integer", minimum: 1 }) }),
      required: Object.freeze(["issueNumber"]),
      additionalProperties: false,
    }),
    action: "read_issue",
  }),
]);

function validateObject(input) {
  if (input === undefined) return {};
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Tool input must be a JSON object.");
  }
  return input;
}

function rejectUnknownKeys(input, allowed) {
  const unknown = Object.keys(input).filter((key) => !allowed.includes(key));
  if (unknown.length) throw new TypeError(`Unsupported tool input field: ${unknown[0]}.`);
}

function validatePerPage(input) {
  const perPage = input.perPage ?? 10;
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 20) {
    throw new RangeError("perPage must be an integer between 1 and 20.");
  }
  return perPage;
}

function boundIssue(issue) {
  const body = typeof issue.body === "string" ? issue.body : "";
  return {
    number: issue.number,
    title: issue.title,
    body: body.slice(0, 5000),
    bodyTruncated: body.length > 5000,
    state: issue.state,
    url: issue.url,
    isPullRequest: issue.isPullRequest === true,
  };
}

export function createToolRegistry({ githubReadClient, allowedTools, onChangeProposal } = {}) {
  if (!githubReadClient || typeof githubReadClient !== "object") {
    throw new TypeError("A read-only GitHub client is required.");
  }

  const allowedNames = allowedTools === undefined ? TOOL_DEFINITIONS.map((tool) => tool.name) : allowedTools;
  if (!Array.isArray(allowedNames) || allowedNames.some((name) => typeof name !== "string" || !TOOL_DEFINITIONS.some((tool) => tool.name === name)) || new Set(allowedNames).size !== allowedNames.length) {
    throw new TypeError("allowedTools must contain unique registered tool names.");
  }
  const allowedSet = new Set(allowedNames);

  const handlers = Object.freeze({
    github_get_repository: async (input, context) => {
      rejectUnknownKeys(input, []);
      if (typeof githubReadClient.getRepository !== "function") throw new Error("GitHub repository read capability is unavailable.");
      return githubReadClient.getRepository(context);
    },
    github_list_open_pull_requests: async (input, context) => {
      rejectUnknownKeys(input, ["perPage"]);
      if (typeof githubReadClient.listOpenPullRequests !== "function") throw new Error("GitHub pull-request read capability is unavailable.");
      return githubReadClient.listOpenPullRequests({ perPage: validatePerPage(input), signal: context.signal });
    },
    github_list_open_issues: async (input, context) => {
      rejectUnknownKeys(input, ["perPage"]);
      if (typeof githubReadClient.listOpenIssues !== "function") throw new Error("GitHub issue read capability is unavailable.");
      return githubReadClient.listOpenIssues({ perPage: validatePerPage(input), signal: context.signal });
    },
    github_review_change_proposal: async (input) => {
      rejectUnknownKeys(input, ["title", "summary", "changes"]);
      if (!Array.isArray(input.changes)) throw new TypeError("changes must be an array.");
      const reviewed = reviewChangeProposal(input);
      if (onChangeProposal !== undefined) {
        if (typeof onChangeProposal !== "function") throw new TypeError("onChangeProposal must be a function.");
        await onChangeProposal(structuredClone(input), reviewed);
      }
      return reviewed;
    },
    github_get_issue: async (input, context) => {
      rejectUnknownKeys(input, ["issueNumber"]);
      if (!Number.isInteger(input.issueNumber) || input.issueNumber < 1) {
        throw new RangeError("issueNumber must be a positive integer.");
      }
      if (typeof githubReadClient.getIssue !== "function") throw new Error("GitHub issue read capability is unavailable.");
      return boundIssue(await githubReadClient.getIssue(input.issueNumber, context));
    },
  });

  return Object.freeze({
    listTools() {
      return TOOL_DEFINITIONS.filter((tool) => allowedSet.has(tool.name)).map(({ name, description, input_schema }) => ({
        name,
        description,
        input_schema: JSON.parse(JSON.stringify(input_schema)),
      }));
    },

    async execute(name, rawInput = {}, context = {}) {
      if (typeof name !== "string" || !allowedSet.has(name) || !Object.hasOwn(handlers, name)) {
        throw new Error("Unknown tool; execution denied by default.");
      }
      const definition = TOOL_DEFINITIONS.find((tool) => tool.name === name);
      assertActionAllowed(definition.action);
      const input = validateObject(rawInput);
      if (context.signal?.aborted) throw context.signal.reason ?? new Error("Operation aborted.");
      const result = await handlers[name](input, context);
      const serialized = JSON.stringify(result) ?? "null";
      if (serialized.length > 20_000) {
        throw new RangeError("Tool output exceeds the 20000-character context limit.");
      }
      return {
        tool: name,
        status: "success",
        data: result ?? null,
      };
    },
  });
}
