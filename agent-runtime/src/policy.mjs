const ALWAYS_BLOCKED = new Set([
  "merge_pull_request",
  "deploy_production",
  "change_billing",
  "change_domain",
  "change_credentials",
  "destructive_database_change",
  "send_external_customer_message",
  "execute_financial_transaction",
  "sign_contract",
  "activate_affiliate_program",
]);

const APPROVAL_REQUIRED = new Set([
  "create_branch",
  "create_pull_request",
  "write_repository_file",
  "modify_nonproduction_database",
  "publish_marketing_content",
  "send_internal_notification",
]);

const READ_ONLY = new Set([
  "read_repository",
  "read_issue",
  "read_pull_request",
  "read_workflow_status",
  "analyze",
  "draft",
  "plan",
]);

export function evaluateAction(action, options = {}) {
  if (typeof action !== "string" || action.trim() === "") {
    throw new TypeError("A non-empty action name is required.");
  }

  const normalized = action.trim().toLowerCase();

  if (ALWAYS_BLOCKED.has(normalized)) {
    return {
      action: normalized,
      allowed: false,
      requiresApproval: true,
      reason: "This action is permanently blocked for the Agent runtime.",
    };
  }

  if (READ_ONLY.has(normalized)) {
    return {
      action: normalized,
      allowed: true,
      requiresApproval: false,
      reason: "Read-only action is permitted.",
    };
  }

  if (APPROVAL_REQUIRED.has(normalized)) {
    const approved = options.humanApproved === true;
    return {
      action: normalized,
      allowed: approved,
      requiresApproval: true,
      reason: approved
        ? "Explicit human approval was supplied for this run."
        : "Explicit human approval is required for this action.",
    };
  }

  return {
    action: normalized,
    allowed: false,
    requiresApproval: true,
    reason: "Unknown actions are denied by default.",
  };
}

export function assertActionAllowed(action, options = {}) {
  const decision = evaluateAction(action, options);

  if (!decision.allowed) {
    const error = new Error(decision.reason);
    error.name = "ActionNotAllowedError";
    error.decision = decision;
    throw error;
  }

  return decision;
}
