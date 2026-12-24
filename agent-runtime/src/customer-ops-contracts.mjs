const SUPPORT_CATEGORIES = Object.freeze([
  "reservation", "change", "cancellation", "refund", "billing", "access", "general", "safety",
]);
const SUPPORT_PRIORITIES = Object.freeze(["low", "normal", "high", "urgent"]);
const MARKETING_CHANNELS = Object.freeze([
  "website", "email", "instagram", "facebook", "linkedin", "google_business_profile",
]);
const RISK_LEVELS = Object.freeze(["low", "medium", "high", "critical"]);
const EXTERNAL_ACTIONS = Object.freeze({
  support: ["send_reply", "close_case", "change_customer_account", "issue_refund"],
  marketing: ["publish", "schedule", "send_campaign", "launch_ads"],
  operations: ["execute", "deploy", "apply_migration", "rotate_secret", "change_permissions"],
});

function assertRecord(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(label + " must be an object.");
  }
}

function assertExactKeys(value, allowed, label) {
  const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
  if (unexpected) throw new TypeError(label + " contains an unsupported field: " + unexpected + ".");
}

function requiredString(value, label, maxLength) {
  if (typeof value !== "string") throw new TypeError(label + " must be a string.");
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) throw new RangeError(label + " is invalid.");
  return normalized;
}

function optionalString(value, label, maxLength) {
  if (value === undefined || value === null || value === "") return undefined;
  return requiredString(value, label, maxLength);
}

function stringList(value, label, maximum, itemLength) {
  if (!Array.isArray(value) || value.length < 1 || value.length > maximum) {
    throw new RangeError(label + " must contain between 1 and " + maximum + " entries.");
  }
  return Object.freeze(value.map((item, index) => requiredString(item, label + " entry " + (index + 1), itemLength)));
}

function containsCommonSensitiveData(value) {
  if (typeof value !== "string") return false;
  const patterns = [
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/i,
    /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret[_-]?key|service[_-]?role[_-]?key|database[_-]?password)\s*[:=]\s*["']?[A-Za-z0-9_./+=-]{16,}/i,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
    /\bAIza[0-9A-Za-z_-]{20,}\b/,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
    /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/,
    /\bsk-[A-Za-z0-9_-]{16,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/i,
    /\bgh[pousr]_[A-Za-z0-9]{20,}\b/i,
    /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
    /\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-.\s]?\d{2}\b/,
    /\b(?:\d[ -]?){13,19}\b/,
    /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/,
  ];
  return patterns.some((pattern) => pattern.test(value));
}

function assertNoCommonSensitiveData(value, label) {
  if (typeof value !== "string") return;
  if (containsCommonSensitiveData(value)) {
    throw new RangeError(label + " must not contain common e-mail, CPF/CNPJ or payment-card patterns.");
  }
}

function safeHttpsUrl(value) {
  const normalized = requiredString(value, "destinationUrl", 2_048);
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new RangeError("destinationUrl must be a valid HTTPS URL.");
  }
  if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) {
    throw new RangeError("destinationUrl must use HTTPS and must not contain embedded credentials.");
  }
  return parsed.toString();
}

export function createSupportReplyDraft(input) {
  assertRecord(input, "Support reply draft");
  assertExactKeys(input, [
    "caseReference", "category", "priority", "language", "subject", "body", "nextStep",
  ], "Support reply draft");

  const caseReference = requiredString(input.caseReference, "caseReference", 120);
  if (!/^[A-Za-z][A-Za-z0-9._:-]{7,119}$/.test(caseReference) ||
      containsCommonSensitiveData(caseReference)) {
    throw new RangeError("caseReference must be an opaque, non-personal reference beginning with a letter.");
  }
  if (!SUPPORT_CATEGORIES.includes(input.category)) throw new RangeError("Unsupported support category.");
  if (!SUPPORT_PRIORITIES.includes(input.priority)) throw new RangeError("Unsupported support priority.");
  if (!["pt-BR", "en", "es"].includes(input.language)) throw new RangeError("Unsupported support language.");

  const subject = requiredString(input.subject, "subject", 160);
  const body = requiredString(input.body, "body", 8_000);
  const nextStep = optionalString(input.nextStep, "nextStep", 500);
  if (containsCommonSensitiveData(subject) || containsCommonSensitiveData(body) || (nextStep && containsCommonSensitiveData(nextStep))) {
    throw new Error("Support drafts must not contain e-mail addresses, CPF/CNPJ, payment-card numbers or similar identifiers.");
  }

  return Object.freeze({
    kind: "support_reply_draft",
    caseReference,
    category: input.category,
    priority: input.priority,
    language: input.language,
    subject,
    body,
    ...(nextStep ? { nextStep } : {}),
    status: "draft",
    deliveryEnabled: false,
    requiresHumanReview: true,
  });
}

export function evaluateSupportOperation(draft, operation) {
  assertRecord(draft, "Support reply draft");
  if (draft.kind !== "support_reply_draft") throw new TypeError("A normalized support draft is required.");
  if (!EXTERNAL_ACTIONS.support.includes(operation)) throw new RangeError("Unsupported support operation.");
  return Object.freeze({
    operation,
    allowed: false,
    executable: false,
    status: "delivery_disabled",
    requiresHumanApproval: true,
    reason: "Customer-facing actions are not connected or authorized by the draft contract.",
  });
}

export function createMarketingDraft(input) {
  assertRecord(input, "Marketing draft");
  assertExactKeys(input, [
    "campaignName", "channel", "objective", "content", "destinationUrl",
    "isAffiliate", "affiliateDisclosure",
  ], "Marketing draft");

  const campaignName = requiredString(input.campaignName, "campaignName", 120);
  if (!MARKETING_CHANNELS.includes(input.channel)) throw new RangeError("Unsupported marketing channel.");
  const objective = requiredString(input.objective, "objective", 500);
  const content = requiredString(input.content, "content", 10_000);
  const destinationUrl = input.destinationUrl === undefined
    ? undefined
    : safeHttpsUrl(input.destinationUrl);
  assertNoCommonSensitiveData(campaignName, "campaignName");
  assertNoCommonSensitiveData(objective, "objective");
  assertNoCommonSensitiveData(content, "content");
  assertNoCommonSensitiveData(destinationUrl, "destinationUrl");
  if (typeof input.isAffiliate !== "boolean") throw new TypeError("isAffiliate must be a boolean.");
  const affiliateDisclosure = optionalString(input.affiliateDisclosure, "affiliateDisclosure", 500);
  if (input.isAffiliate && !affiliateDisclosure) {
    throw new TypeError("Affiliate content requires an explicit disclosure before it can be reviewed.");
  }
  if (!input.isAffiliate && affiliateDisclosure) {
    throw new TypeError("Affiliate disclosure is only valid when isAffiliate is true.");
  }
  assertNoCommonSensitiveData(affiliateDisclosure, "affiliateDisclosure");

  return Object.freeze({
    kind: "marketing_draft",
    campaignName,
    channel: input.channel,
    objective,
    content,
    ...(destinationUrl ? { destinationUrl } : {}),
    isAffiliate: input.isAffiliate,
    ...(affiliateDisclosure ? { affiliateDisclosure } : {}),
    status: "draft",
    publicationEnabled: false,
    factualReviewRequired: true,
    requiresHumanReview: true,
  });
}

export function evaluateMarketingOperation(draft, operation) {
  assertRecord(draft, "Marketing draft");
  if (draft.kind !== "marketing_draft") throw new TypeError("A normalized marketing draft is required.");
  if (!EXTERNAL_ACTIONS.marketing.includes(operation)) throw new RangeError("Unsupported marketing operation.");
  return Object.freeze({
    operation,
    allowed: false,
    executable: false,
    status: "publication_disabled",
    requiresHumanApproval: true,
    reason: "Marketing publication, scheduling, messaging and advertising are not connected or authorized by the draft contract.",
  });
}

export function createOperationsChangePlan(input) {
  assertRecord(input, "Operations change plan");
  assertExactKeys(input, [
    "title", "objective", "riskLevel", "ownerRole", "preconditions", "steps", "rollbackSteps",
  ], "Operations change plan");

  const title = requiredString(input.title, "title", 160);
  const objective = requiredString(input.objective, "objective", 1_000);
  if (!RISK_LEVELS.includes(input.riskLevel)) throw new RangeError("Unsupported riskLevel.");
  if (!["engineering", "operations", "security", "database"].includes(input.ownerRole)) {
    throw new RangeError("ownerRole must identify an approved operational role.");
  }
  const preconditions = stringList(input.preconditions, "preconditions", 12, 500);
  const steps = stringList(input.steps, "steps", 12, 1_000);
  const rollbackSteps = stringList(input.rollbackSteps, "rollbackSteps", 12, 1_000);
  for (const [label, value] of [
    ["title", title],
    ["objective", objective],
    ...preconditions.map((item) => ["preconditions", item]),
    ...steps.map((item) => ["steps", item]),
    ...rollbackSteps.map((item) => ["rollbackSteps", item]),
  ]) {
    assertNoCommonSensitiveData(value, label);
  }

  return Object.freeze({
    kind: "operations_change_plan",
    title,
    objective,
    riskLevel: input.riskLevel,
    ownerRole: input.ownerRole,
    preconditions,
    steps,
    rollbackSteps,
    status: "draft",
    executionEnabled: false,
    requiresHumanApproval: true,
  });
}

export function evaluateOperationsAction(plan, operation) {
  assertRecord(plan, "Operations change plan");
  if (plan.kind !== "operations_change_plan") throw new TypeError("A normalized operations plan is required.");
  if (!EXTERNAL_ACTIONS.operations.includes(operation)) throw new RangeError("Unsupported operations action.");
  return Object.freeze({
    operation,
    allowed: false,
    executable: false,
    status: "execution_disabled",
    requiresHumanApproval: true,
    reason: "Infrastructure and database operations remain proposal-only in this contract layer.",
  });
}
