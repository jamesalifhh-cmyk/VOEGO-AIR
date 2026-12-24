const PAYMENT_OPERATIONS = Object.freeze(["create_checkout", "authorize", "capture", "void", "refund"]);
const PAYMENT_EVENT_TYPES = new Set([
  "SESSION_CREATED", "AUTHORIZED", "CAPTURED", "FAILED", "VOIDED",
  "PARTIALLY_REFUNDED", "REFUNDED",
]);
const MAX_TRACKED_PROVIDER_EVENTS = 64;
const PROVIDER_REFERENCE_REQUIRED = new Set([
  "SESSION_CREATED", "AUTHORIZED", "CAPTURED", "VOIDED", "PARTIALLY_REFUNDED", "REFUNDED",
]);

const TRANSITIONS = Object.freeze({
  draft: Object.freeze({ SESSION_CREATED: "awaiting_provider" }),
  awaiting_provider: Object.freeze({ AUTHORIZED: "authorized", FAILED: "failed" }),
  authorized: Object.freeze({ CAPTURED: "captured", VOIDED: "cancelled" }),
  captured: Object.freeze({ PARTIALLY_REFUNDED: "partially_refunded", REFUNDED: "refunded" }),
  partially_refunded: Object.freeze({
    PARTIALLY_REFUNDED: "partially_refunded",
    REFUNDED: "refunded",
  }),
  failed: Object.freeze({}),
  cancelled: Object.freeze({}),
  refunded: Object.freeze({}),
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

function requiredString(value, label, maxLength, pattern) {
  if (typeof value !== "string") throw new TypeError(label + " must be a string.");
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength || (pattern && !pattern.test(normalized))) {
    throw new RangeError(label + " is invalid.");
  }
  return normalized;
}

function optionalString(value, label, maxLength) {
  if (value === undefined || value === null || value === "") return undefined;
  return requiredString(value, label, maxLength);
}

function assertNoSensitiveIdentifier(value, label) {
  if (value === undefined || value === null) return;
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
    /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/,
    /\b(?:\d[ -]?){13,19}\b/,
  ];
  if (patterns.some((pattern) => pattern.test(value))) {
    throw new RangeError(label + " must not contain personal, payment or credential data.");
  }
}

function providerEventId(value) {
  const eventId = requiredString(value, "providerEventId", 180, /^[A-Za-z0-9._:-]+$/);
  assertNoSensitiveIdentifier(eventId, "providerEventId");
  return eventId;
}

export function createPaymentIntent(input) {
  assertRecord(input, "Payment intent");
  assertExactKeys(input, [
    "idempotencyKey", "reservationId", "amountMinor", "currency", "description", "providerCode",
  ], "Payment intent");

  const idempotencyKey = requiredString(
    input.idempotencyKey,
    "idempotencyKey",
    128,
    /^[A-Za-z0-9._:-]{16,128}$/,
  );
  assertNoSensitiveIdentifier(idempotencyKey, "idempotencyKey");
  const reservationId = requiredString(input.reservationId, "reservationId", 180);
  assertNoSensitiveIdentifier(reservationId, "reservationId");
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 1) {
    throw new RangeError("amountMinor must be a positive safe integer in the currency's minor unit.");
  }
  const currency = requiredString(input.currency, "currency", 3, /^[A-Z]{3}$/);
  const description = optionalString(input.description, "description", 160);
  assertNoSensitiveIdentifier(description, "description");
  const providerCode = optionalString(input.providerCode, "providerCode", 60);
  assertNoSensitiveIdentifier(providerCode, "providerCode");
  if (providerCode && !/^[a-z0-9][a-z0-9._-]*$/i.test(providerCode)) {
    throw new RangeError("providerCode has an invalid format.");
  }

  return Object.freeze({
    kind: "payment_intent",
    idempotencyKey,
    reservationId,
    amountMinor: input.amountMinor,
    currency,
    ...(description ? { description } : {}),
    ...(providerCode ? { providerCode } : {}),
    state: "draft",
    version: 0,
    capturedMinor: 0,
    refundedMinor: 0,
    providerConfigured: false,
    executionEnabled: false,
    humanApprovalRequired: true,
    processedProviderEventIds: Object.freeze([]),
  });
}

export function evaluatePaymentOperation(intent, operation) {
  assertRecord(intent, "Payment intent");
  if (intent.kind !== "payment_intent") throw new TypeError("A normalized payment intent is required.");
  if (!PAYMENT_OPERATIONS.includes(operation)) throw new RangeError("Unsupported payment operation.");

  return Object.freeze({
    operation,
    allowed: false,
    executable: false,
    status: "provider_not_configured",
    requiresExternalApproval: true,
    requiresHumanApproval: true,
    reason: "No payment service provider is configured. Card data is never accepted or stored by this contract; no payment operation was attempted.",
  });
}

export function getPaymentTransitions(state) {
  if (!Object.hasOwn(TRANSITIONS, state)) throw new RangeError("Unknown payment state.");
  return Object.keys(TRANSITIONS[state]);
}

export function applyPaymentEvent(intent, event, context = {}) {
  assertRecord(intent, "Payment intent");
  assertRecord(event, "Payment provider event");
  assertRecord(context, "Payment event context");
  assertExactKeys(context, ["providerEventVerified"], "Payment event context");
  assertExactKeys(event, [
    "type", "expectedVersion", "providerEventId", "providerReference", "amountMinor", "reasonCode",
  ], "Payment provider event");

  if (intent.kind !== "payment_intent" || !Object.hasOwn(TRANSITIONS, intent.state)) {
    throw new TypeError("Payment intent state is invalid.");
  }
  if (!Number.isSafeInteger(intent.version) || intent.version < 0) {
    throw new TypeError("Payment intent version is invalid.");
  }
  if (!Number.isSafeInteger(intent.amountMinor) || intent.amountMinor < 1) {
    throw new TypeError("Payment intent amount is invalid.");
  }
  if (!Array.isArray(intent.processedProviderEventIds) ||
      intent.processedProviderEventIds.some((id) => typeof id !== "string")) {
    throw new TypeError("Payment provider event history is invalid.");
  }
  if (!Number.isSafeInteger(intent.capturedMinor) || intent.capturedMinor < 0 ||
      !Number.isSafeInteger(intent.refundedMinor) || intent.refundedMinor < 0 ||
      intent.refundedMinor > intent.capturedMinor || intent.capturedMinor > intent.amountMinor) {
    throw new TypeError("Payment amount history is invalid.");
  }
  if (!Number.isSafeInteger(event.expectedVersion) || event.expectedVersion < 0) {
    throw new TypeError("expectedVersion must be a non-negative integer.");
  }
  if (context.providerEventVerified !== true) {
    throw new Error("Payment events may be applied only after server-side signature verification.");
  }
  if (!PAYMENT_EVENT_TYPES.has(event.type)) throw new RangeError("Unsupported payment event.");
  const eventId = providerEventId(event.providerEventId);
  if (intent.processedProviderEventIds.includes(eventId)) {
    return Object.freeze({ ...intent, duplicateProviderEvent: true });
  }
  if (event.expectedVersion !== intent.version) {
    const error = new Error("Payment intent version conflict; reload the current state before retrying.");
    error.name = "PaymentVersionConflictError";
    throw error;
  }

  const nextState = TRANSITIONS[intent.state][event.type];
  if (!nextState) throw new Error("Payment event is not valid for the current state.");

  const referenceRequired = PROVIDER_REFERENCE_REQUIRED.has(event.type);
  const providerReference = optionalString(event.providerReference, "providerReference", 200);
  assertNoSensitiveIdentifier(providerReference, "providerReference");
  if (referenceRequired && !providerReference) {
    throw new TypeError("A provider reference is required for successful payment lifecycle events.");
  }
  if (!referenceRequired && providerReference) {
    throw new TypeError("This payment event must not contain a provider reference.");
  }

  const amountRequired = ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(event.type);
  if (amountRequired && event.amountMinor === undefined) {
    throw new TypeError("amountMinor is required for capture and refund events.");
  }
  if (!amountRequired && event.amountMinor !== undefined) {
    throw new TypeError("amountMinor is only valid for capture and refund events.");
  }
  if (event.type !== "FAILED" && event.reasonCode !== undefined) {
    throw new TypeError("reasonCode is only valid for failed provider events.");
  }

  let capturedMinor = intent.capturedMinor ?? 0;
  let refundedMinor = intent.refundedMinor ?? 0;
  if (event.type === "CAPTURED") {
    if (event.amountMinor !== intent.amountMinor) {
      throw new RangeError("This contract supports full capture only; the captured amount must equal the authorized intent amount.");
    }
    capturedMinor = event.amountMinor;
  }
  if (event.type === "PARTIALLY_REFUNDED" || event.type === "REFUNDED") {
    if (!Number.isSafeInteger(event.amountMinor) || event.amountMinor <= refundedMinor || event.amountMinor > capturedMinor) {
      throw new RangeError("amountMinor must be the new cumulative refunded amount and cannot exceed the captured amount.");
    }
    if (event.type === "PARTIALLY_REFUNDED" && event.amountMinor >= capturedMinor) {
      throw new RangeError("A partial refund must be less than the captured amount.");
    }
    if (event.type === "REFUNDED" && event.amountMinor !== capturedMinor) {
      throw new RangeError("A full refund must equal the captured amount.");
    }
    refundedMinor = event.amountMinor;
  }

  const reasonCode = optionalString(event.reasonCode, "reasonCode", 80);
  assertNoSensitiveIdentifier(reasonCode, "reasonCode");
  if (reasonCode && !/^[A-Za-z0-9._-]+$/.test(reasonCode)) {
    throw new RangeError("reasonCode has an invalid format.");
  }

  const processedProviderEventIds = Array.isArray(intent.processedProviderEventIds)
    ? intent.processedProviderEventIds.slice()
    : [];
  processedProviderEventIds.push(eventId);

  return Object.freeze({
    ...intent,
    state: nextState,
    version: intent.version + 1,
    capturedMinor,
    refundedMinor,
    processedProviderEventIds: Object.freeze(processedProviderEventIds.slice(-MAX_TRACKED_PROVIDER_EVENTS)),
    lastEvent: Object.freeze({
      type: event.type,
      providerEventId: eventId,
      ...(providerReference ? { providerReference } : {}),
      ...(reasonCode ? { reasonCode } : {}),
    }),
  });
}
