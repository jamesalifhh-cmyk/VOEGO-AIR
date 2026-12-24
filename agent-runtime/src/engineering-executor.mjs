import { randomUUID } from "node:crypto";
import { reviewChangeProposal } from "./change-proposal.mjs";

function safeSlug(value) {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .split("-")
    .filter(Boolean)
    .slice(0, 5)
    .join("-");
  return slug || "code-change";
}

function safeRunId(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9-]{1,80}$/.test(value)) {
    throw new TypeError("runId must contain only letters, digits and hyphens.");
  }
  return value.toLowerCase().replace(/-/g, "").slice(0, 10) || "run";
}

function escapeMarkdown(value) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/[<>\[\]|]/g, (character) => ({ "<": "&lt;", ">": "&gt;", "[": "&#91;", "]": "&#93;", "|": "&#124;" })[character])
    .replace(/[`*_]/g, "\\$&")
    .replace(/\r?\n/g, " ");
}

export async function executeEngineeringProposal({
  proposal,
  githubWriteClient,
  humanApproved = false,
  runId = randomUUID(),
  signal,
} = {}) {
  if (humanApproved !== true) {
    const error = new Error("Explicit approval is required before repository writes.");
    error.name = "ApprovalRequiredError";
    throw error;
  }
  if (!githubWriteClient ||
      typeof githubWriteClient.createTaskBranch !== "function" ||
      typeof githubWriteClient.writeAgentFile !== "function" ||
      typeof githubWriteClient.openDraftPullRequest !== "function") {
    throw new TypeError("A complete GitHub change client is required.");
  }
  if (signal?.aborted) {
    return { status: "cancelled", writesPerformed: false, pullRequestCreated: false };
  }

  const validated = reviewChangeProposal(proposal);
  const branch = `agent/task-${safeSlug(validated.title)}-${safeRunId(runId)}`;
  const created = await githubWriteClient.createTaskBranch({
    branch,
    baseBranch: "main",
    humanApproved: true,
    signal,
  });
  const commits = [];

  for (const change of proposal.changes) {
    if (signal?.aborted) {
      return {
        status: "cancelled",
        branch,
        baseSha: created.baseSha,
        commits,
        writesPerformed: commits.length > 0,
        pullRequestCreated: false,
      };
    }
    const file = await githubWriteClient.writeAgentFile({
      path: change.path,
      content: change.content,
      branch,
      message: `agent: update ${change.path.split("/").at(-1)}`,
      humanApproved: true,
      signal,
    });
    commits.push({ path: file.path, commitSha: file.commitSha });
  }

  if (signal?.aborted) {
    return {
      status: "cancelled",
      branch,
      baseSha: created.baseSha,
      commits,
      writesPerformed: commits.length > 0,
      pullRequestCreated: false,
    };
  }

  const warningText = validated.warnings.length
    ? validated.warnings.map((warning) => `- ${escapeMarkdown(warning)}`).join("\n")
    : "- Nenhum alerta estático identificado; CI e revisão humana continuam obrigatórios.";
  const body = [
    "## Proposta gerada pelo VOEGO AIR Agent",
    "",
    escapeMarkdown(validated.summary),
    "",
    "## Arquivos",
    ...commits.map((file) => `- \`${escapeMarkdown(file.path)}\` — commit \`${file.commitSha}\``),
    "",
    "## Alertas da validação estática",
    warningText,
    "",
    "## Revisão obrigatória",
    "- Pull Request criada como draft.",
    "- Executar a suíte completa de testes e revisar o diff antes de qualquer merge.",
    "- Nenhuma publicação, pagamento ou operação externa foi executada.",
  ].join("\n");

  const pullRequest = await githubWriteClient.openDraftPullRequest({
    branch,
    title: `[VOEGO Agent] ${validated.title}`.slice(0, 120),
    body,
    humanApproved: true,
    signal,
  });

  return {
    status: "review_required",
    branch,
    baseSha: created.baseSha,
    commits,
    pullRequest,
    fileCount: commits.length,
    warnings: validated.warnings,
    writesPerformed: true,
    pullRequestCreated: true,
  };
}
