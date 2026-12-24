const PRODUCT_TYPES = Object.freeze(["flight", "stay", "car", "experience", "package"]);
const OPERATIONS = Object.freeze([
  "search_availability",
  "request_quote",
  "create_booking",
  "read_booking",
  "change_booking",
  "cancel_booking",
]);
const VERIFIED_EVENTS = new Set([
  "QUOTE_RECEIVED",
  "CONFIRMED",
  "PROVIDER_FAILED",
  "CHANGE_CONFIRMED",
  "CHANGE_FAILED",
  "CANCELLED",
  "CANCELLATION_FAILED",
]);
const MAX_TRACKED_PROVIDER_EVENTS = 64;

const TRANSITIONS = Object.freeze({
  draft: Object.freeze({ REQUEST_QUOTE: "quote_pending" }),
  quote_pending: Object.freeze({ QUOTE_RECEIVED: "quoted", PROVIDER_FAILED: "failed" }),
  quoted: Object.freeze({ REQUEST_CONFIRMATION: "confirmation_pending" }),
  confirmation_pending: Object.freeze({ CONFIRMED: "confirmed", PROVIDER_FAILED: "failed" }),
  confirmed: Object.freeze({
    REQUEST_CHANGE: "change_pending",
    REQUEST_CANCELLATION: "cancellation_pending",
  }),
  change_pending: Object.freeze({ CHANGE_CONFIRMED: "confirmed", CHANGE_FAILED: "confirmed" }),
  cancellation_pending: Object.freeze({ CANCELLED: "cancelled", CANCELLATION_FAILED: "confirmed" }),
  failed: Object.freeze({}),
  cancelled: Object.freeze({}),
});

const EVENT_TYPES = new Set(Object.values(TRANSITIONS).flatMap((transitions) => Object.keys(transitions)));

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

function validDate(value, label) {
  if (value === undefined || value === null || value === "") return undefined;
  const normalized = requiredString(value, label, 10, /^\d{4}-\d{2}-\d{2}$/);
  const date = new Date(normalized + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== normalized) {
    throw new RangeError(label + " must be a real calendar date in YYYY-MM-DD format.");
  }
  return normalized;
}

function normalizeEventId(value) {
  const eventId = requiredString(value, "providerEventId", 180, /^[A-Za-z0-9._:-]+$/);
  assertNoSensitiveIdentifier(eventId, "providerEventId");
  return eventId;
}

export function createReservationRequest(input) {
  assertRecord(input, "Reservation request");
  const allowed = [
    "idempotencyKey", "productType", "productRef", "providerCode",
    "origin", "destination", "startDate", "endDate", "partySize",
  ];
  assertExactKeys(input, allowed, "Reservation request");

  const idempotencyKey = requiredString(
    input.idempotencyKey,
    "idempotencyKey",
    128,
    /^[A-Za-z0-9._:-]{16,128}$/,
  );
  assertNoSensitiveIdentifier(idempotencyKey, "idempotencyKey");
  if (!PRODUCT_TYPES.includes(input.productType)) {
    throw new RangeError("productType must be one of the supported travel product types.");
  }

  const productRef = requiredString(input.productRef, "productRef", 180);
  assertNoSensitiveIdentifier(productRef, "productRef");
  const providerCode = optionalString(input.providerCode, "providerCode", 60);
  assertNoSensitiveIdentifier(providerCode, "providerCode");
  if (providerCode && !/^[a-z0-9][a-z0-9._-]*$/i.test(providerCode)) {
    throw new RangeError("providerCode has an invalid format.");
  }

  const origin = optionalString(input.origin, "origin", 120);
  const destination = optionalString(input.destination, "destination", 120);
  assertNoSensitiveIdentifier(origin, "origin");
  assertNoSensitiveIdentifier(destination, "destination");

  const startDate = validDate(input.startDate, "startDate");
  const endDate = validDate(input.endDate, "endDate");
  if (startDate && endDate && endDate < startDate) {
    throw new RangeError("endDate must be on or after startDate.");
  }

  let partySize;
  if (input.partySize !== undefined) {
    if (!Number.isInteger(input.partySize) || input.partySize < 1 || input.partySize > 20) {
      throw new RangeError("partySize must be an integer between 1 and 20.");
    }
    partySize = input.partySize;
  }

  const request = {
    kind: "reservation_request",
    idempotencyKey,
    productType: input.productType,
    productRef,
    state: "draft",
    version: 0,
    providerConfigured: false,
    executionEnabled: false,
    humanApprovalRequired: true,
    processedProviderEventIds: Object.freeze([]),
  };

  for (const [key, value] of Object.entries({
    providerCode,
    origin,
    destination,
    startDate,
    endDate,
    partySize,
  })) {
    if (value !== undefined) request[key] = value;
  }

  return Object.freeze(request);
}

export function evaluateReservationOperation(request, operation) {
  assertRecord(request, "Reservation request");
  if (request.kind !== "reservation_request") throw new TypeError("A normalized reservation request is required.");
  if (!OPERATIONS.includes(operation)) throw new RangeError("Unsupported reservation operation.");

  return Object.freeze({
    operation,
    allowed: false,
    executable: false,
    status: "provider_not_configured",
    requiresExternalApproval: true,
    requiresHumanApproval: true,
    reason: "No reservation provider adapter is configured in this contract layer. No supplier request or booking was made.",
  });
}

export function getReservationTransitions(state) {
  if (!Object.hasOwn(TRANSITIONS, state)) throw new RangeError("Unknown reservation state.");
  return Object.keys(TRANSITIONS[state]);
}

export function applyReservationEvent(reservation, event, context = {}) {
  assertRecord(reservation, "Reservation");
  assertRecord(event, "Reservation event");
  assertRecord(context, "Reservation event context");
  assertExactKeys(context, ["providerEventVerified"], "Reservation event context");
  assertExactKeys(event, [
    "type", "expectedVersion", "providerEventId", "providerReference", "reasonCode",
  ], "Reservation event");

  if (reservation.kind !== "reservation_request" || !Object.hasOwn(TRANSITIONS, reservation.state)) {
    throw new TypeError("Reservation state is invalid.");
  }
  if (!Number.isSafeInteger(reservation.version) || reservation.version < 0) {
    throw new TypeError("Reservation version is invalid.");
  }
  if (!Number.isSafeInteger(event.expectedVersion) || event.expectedVersion < 0) {
    throw new TypeError("expectedVersion must be a non-negative integer.");
  }
  if (!Array.isArray(reservation.processedProviderEventIds) ||
      reservation.processedProviderEventIds.some((id) => typeof id !== "string")) {
    throw new TypeError("Reservation provider event history is invalid.");
  }
  if (typeof event.type !== "string" || !EVENT_TYPES.has(event.type)) {
    throw new RangeError("Unsupported reservation event.");
  }

  const providerEventVerified = context.providerEventVerified === true;
  if (VERIFIED_EVENTS.has(event.type) && !providerEventVerified) {
    throw new Error("Provider events may be applied only after server-side signature verification.");
  }
  if (!VERIFIED_EVENTS.has(event.type) && (
    event.providerEventId !== undefined || event.providerReference !== undefined
  )) {
    throw new TypeError("Internal reservation requests cannot contain provider event data.");
  }

  let providerEventId;
  if (VERIFIED_EVENTS.has(event.type)) {
    providerEventId = normalizeEventId(event.providerEventId);
    if (reservation.processedProviderEventIds.includes(providerEventId)) {
      return Object.freeze({ ...reservation, duplicateProviderEvent: true });
    }
  }

  if (event.expectedVersion !== reservation.version) {
    const error = new Error("Reservation version conflict; reload the current state before retrying.");
    error.name = "ReservationVersionConflictError";
    throw error;
  }

  const nextState = TRANSITIONS[reservation.state][event.type];
  if (!nextState) throw new Error("Reservation event is not valid for the current state.");
  const providerReference = optionalString(event.providerReference, "providerReference", 200);
  assertNoSensitiveIdentifier(providerReference, "providerReference");
  const referenceRequired = ["QUOTE_RECEIVED", "CONFIRMED", "CHANGE_CONFIRMED"].includes(event.type);
  if (referenceRequired && !providerReference) {
    throw new TypeError("A verified provider reference is required for this event.");
  }
  if (!referenceRequired && providerReference) {
    throw new TypeError("This reservation event must not contain a provider reference.");
  }
  const reasonCode = optionalString(event.reasonCode, "reasonCode", 80);
  assertNoSensitiveIdentifier(reasonCode, "reasonCode");
  const reasonRequired = ["PROVIDER_FAILED", "CHANGE_FAILED", "CANCELLATION_FAILED"].includes(event.type);
  if (reasonRequired && !reasonCode) throw new TypeError("A reasonCode is required for a provider failure event.");
  if (!reasonRequired && reasonCode) throw new TypeError("reasonCode is only valid for provider failure events.");
  if (reasonCode && !/^[A-Za-z0-9._-]+$/.test(reasonCode)) {
    throw new RangeError("reasonCode has an invalid format.");
  }

  const ids = Array.isArray(reservation.processedProviderEventIds)
    ? reservation.processedProviderEventIds.slice()
    : [];
  if (providerEventId) ids.push(providerEventId);

  const next = {
    ...reservation,
    state: nextState,
    version: reservation.version + 1,
    processedProviderEventIds: Object.freeze(ids.slice(-MAX_TRACKED_PROVIDER_EVENTS)),
    lastEvent: Object.freeze({
      type: event.type,
      ...(providerEventId ? { providerEventId } : {}),
      ...(providerReference ? { providerReference } : {}),
      ...(reasonCode ? { reasonCode } : {}),
    }),
  };

  return Object.freeze(next);
}
