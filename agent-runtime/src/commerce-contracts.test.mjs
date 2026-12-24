import test from "node:test";
import assert from "node:assert/strict";
import {
  applyReservationEvent,
  createReservationRequest,
  evaluateReservationOperation,
  getReservationTransitions,
} from "./reservation-contract.mjs";
import {
  applyPaymentEvent,
  createPaymentIntent,
  evaluatePaymentOperation,
  getPaymentTransitions,
} from "./payment-contract.mjs";

const reservationInput = {
  idempotencyKey: "voego-reservation-0001",
  productType: "flight",
  productRef: "search-result-123",
  origin: "GRU",
  destination: "LIS",
  startDate: "2027-05-10",
  endDate: "2027-05-20",
  partySize: 2,
};

const paymentInput = {
  idempotencyKey: "voego-payment-000001",
  reservationId: "reservation-123",
  amountMinor: 123450,
  currency: "BRL",
  description: "Reserva de viagem",
};

test("reservation request accepts bounded non-sensitive travel criteria", () => {
  const request = createReservationRequest(reservationInput);
  assert.equal(request.state, "draft");
  assert.equal(request.executionEnabled, false);
  assert.equal(request.providerConfigured, false);
  assert.equal(request.partySize, 2);
  assert.throws(() => request.processedProviderEventIds.push("evt-mutated"), TypeError);
});

test("reservation request rejects unknown personal or payment fields", () => {
  assert.throws(
    () => createReservationRequest({ ...reservationInput, passportNumber: "DO-NOT-STORE" }),
    /unsupported field/,
  );
  assert.throws(
    () => createReservationRequest({ ...reservationInput, cardNumber: "4111111111111111" }),
    /unsupported field/,
  );
});

test("reservation request validates dates and idempotency keys", () => {
  assert.throws(() => createReservationRequest({ ...reservationInput, startDate: "2027-02-30" }), /real calendar date/);
  assert.throws(() => createReservationRequest({ ...reservationInput, endDate: "2027-05-01" }), /on or after/);
  assert.throws(() => createReservationRequest({ ...reservationInput, idempotencyKey: "short" }), /invalid/);
});

test("reservation criteria and references reject common personal and payment data", () => {
  assert.throws(
    () => createReservationRequest({ ...reservationInput, origin: "cliente@example.com" }),
    /must not contain personal/,
  );
  assert.throws(
    () => createReservationRequest({ ...reservationInput, productRef: "4111111111111111" }),
    /must not contain personal/,
  );
});

test("reservation idempotency and provider event identifiers reject card-like numbers", () => {
  assert.throws(
    () => createReservationRequest({ ...reservationInput, idempotencyKey: "4111111111111111" }),
    /must not contain personal/,
  );
  const request = createReservationRequest(reservationInput);
  const pending = applyReservationEvent(request, { type: "REQUEST_QUOTE", expectedVersion: 0 });
  assert.throws(
    () => applyReservationEvent(
      pending,
      { type: "QUOTE_RECEIVED", expectedVersion: 1, providerEventId: "4111111111111111", providerReference: "quote-ref" },
      { providerEventVerified: true },
    ),
    /must not contain personal/,
  );
});

test("reservation operations remain blocked without a configured provider", () => {
  const request = createReservationRequest(reservationInput);
  const decision = evaluateReservationOperation(request, "create_booking");
  assert.equal(decision.allowed, false);
  assert.equal(decision.executable, false);
  assert.equal(decision.status, "provider_not_configured");
});

test("reservation state transitions enforce sequence and optimistic versioning", () => {
  let request = createReservationRequest(reservationInput);
  request = applyReservationEvent(request, { type: "REQUEST_QUOTE", expectedVersion: 0 });
  assert.equal(request.state, "quote_pending");
  assert.throws(
    () => applyReservationEvent(request, { type: "REQUEST_CONFIRMATION", expectedVersion: 0 }),
    { name: "ReservationVersionConflictError" },
  );
  assert.deepEqual(getReservationTransitions("quoted"), ["REQUEST_CONFIRMATION"]);
});

test("reservation provider events require verification and are idempotent", () => {
  let request = createReservationRequest(reservationInput);
  request = applyReservationEvent(request, { type: "REQUEST_QUOTE", expectedVersion: 0 });
  assert.throws(
    () => applyReservationEvent(
      request,
      { type: "QUOTE_RECEIVED", expectedVersion: 1, providerEventId: "evt-quote-1", providerReference: "quote-1" },
    ),
    /signature verification/,
  );
  request = applyReservationEvent(
    request,
    { type: "QUOTE_RECEIVED", expectedVersion: 1, providerEventId: "evt-quote-1", providerReference: "quote-1" },
    { providerEventVerified: true },
  );
  const duplicate = applyReservationEvent(
    request,
    { type: "QUOTE_RECEIVED", expectedVersion: 1, providerEventId: "evt-quote-1", providerReference: "quote-1" },
    { providerEventVerified: true },
  );
  assert.equal(request.state, "quoted");
  assert.equal(duplicate.duplicateProviderEvent, true);
});

test("payment intent accepts amounts only as integer minor units", () => {
  const intent = createPaymentIntent(paymentInput);
  assert.equal(intent.amountMinor, 123450);
  assert.equal(intent.state, "draft");
  assert.equal(intent.executionEnabled, false);
  assert.throws(() => intent.processedProviderEventIds.push("evt-mutated"), TypeError);
  assert.throws(() => createPaymentIntent({ ...paymentInput, amountMinor: 12.34 }), /positive safe integer/);
  const tampered = { ...intent, amountMinor: 0 };
  assert.throws(
    () => applyPaymentEvent(
      tampered,
      { type: "SESSION_CREATED", expectedVersion: 0, providerEventId: "evt-bad-amount", providerReference: "session-bad" },
      { providerEventVerified: true },
    ),
    /intent amount is invalid/,
  );
});

test("payment intent rejects all cardholder data and provider tokens", () => {
  assert.throws(
    () => createPaymentIntent({ ...paymentInput, cardNumber: "4111111111111111" }),
    /unsupported field/,
  );
  assert.throws(
    () => createPaymentIntent({ ...paymentInput, paymentMethodToken: "secret-token" }),
    /unsupported field/,
  );
});

test("payment references and descriptions reject common personal and payment data", () => {
  assert.throws(
    () => createPaymentIntent({ ...paymentInput, reservationId: "cliente@example.com" }),
    /must not contain personal/,
  );
  assert.throws(
    () => createPaymentIntent({ ...paymentInput, description: "Cartão 4111111111111111" }),
    /must not contain personal/,
  );
});

test("payment idempotency and provider event identifiers reject card-like numbers", () => {
  assert.throws(
    () => createPaymentIntent({ ...paymentInput, idempotencyKey: "4111111111111111" }),
    /must not contain personal/,
  );
  const intent = createPaymentIntent(paymentInput);
  assert.throws(
    () => applyPaymentEvent(
      intent,
      { type: "SESSION_CREATED", expectedVersion: 0, providerEventId: "4111111111111111", providerReference: "session-ref" },
      { providerEventVerified: true },
    ),
    /must not contain personal/,
  );
});

test("payment operations remain blocked without a configured PSP", () => {
  const intent = createPaymentIntent(paymentInput);
  for (const operation of ["create_checkout", "authorize", "capture", "void", "refund"]) {
    const decision = evaluatePaymentOperation(intent, operation);
    assert.equal(decision.allowed, false);
    assert.equal(decision.executable, false);
  }
});

test("payment provider events are verified, versioned and idempotent", () => {
  let intent = createPaymentIntent(paymentInput);
  assert.throws(
    () => applyPaymentEvent(intent, {
      type: "SESSION_CREATED", expectedVersion: 0, providerEventId: "evt-session-1", providerReference: "session-1",
    }),
    /signature verification/,
  );
  assert.throws(
    () => applyPaymentEvent(
      intent,
      { type: "SESSION_CREATED", expectedVersion: 0, providerEventId: "evt-missing-reference" },
      { providerEventVerified: true },
    ),
    /provider reference is required/,
  );
  intent = applyPaymentEvent(
    intent,
    { type: "SESSION_CREATED", expectedVersion: 0, providerEventId: "evt-session-1", providerReference: "session-1" },
    { providerEventVerified: true },
  );
  intent = applyPaymentEvent(
    intent,
    { type: "AUTHORIZED", expectedVersion: 1, providerEventId: "evt-auth-1", providerReference: "authorization-1" },
    { providerEventVerified: true },
  );
  intent = applyPaymentEvent(
    intent,
    { type: "CAPTURED", expectedVersion: 2, providerEventId: "evt-capture-1", providerReference: "capture-1", amountMinor: 123450 },
    { providerEventVerified: true },
  );
  assert.equal(intent.state, "captured");
  assert.equal(intent.capturedMinor, 123450);
  const duplicate = applyPaymentEvent(
    intent,
    { type: "CAPTURED", expectedVersion: 2, providerEventId: "evt-capture-1", providerReference: "capture-1", amountMinor: 123450 },
    { providerEventVerified: true },
  );
  assert.equal(duplicate.duplicateProviderEvent, true);
});

test("payment refunds are cumulative and cannot exceed the captured amount", () => {
  let intent = createPaymentIntent(paymentInput);
  intent = applyPaymentEvent(intent, {
    type: "SESSION_CREATED", expectedVersion: 0, providerEventId: "evt-session-2", providerReference: "session-2",
  }, { providerEventVerified: true });
  intent = applyPaymentEvent(intent, {
    type: "AUTHORIZED", expectedVersion: 1, providerEventId: "evt-auth-2", providerReference: "authorization-2",
  }, { providerEventVerified: true });
  intent = applyPaymentEvent(intent, {
    type: "CAPTURED", expectedVersion: 2, providerEventId: "evt-capture-2", providerReference: "capture-2", amountMinor: 123450,
  }, { providerEventVerified: true });
  intent = applyPaymentEvent(intent, {
    type: "PARTIALLY_REFUNDED", expectedVersion: 3, providerEventId: "evt-refund-1", providerReference: "refund-1", amountMinor: 50000,
  }, { providerEventVerified: true });
  assert.equal(intent.state, "partially_refunded");
  assert.equal(intent.refundedMinor, 50000);
  assert.throws(() => applyPaymentEvent(intent, {
    type: "REFUNDED", expectedVersion: 4, providerEventId: "evt-refund-2", providerReference: "refund-2", amountMinor: 123449,
  }, { providerEventVerified: true }), /equal the captured amount/);
});

test("payment transitions expose only valid transitions", () => {
  assert.deepEqual(getPaymentTransitions("draft"), ["SESSION_CREATED"]);
  assert.deepEqual(getPaymentTransitions("refunded"), []);
});


test("reservation and payment contracts reject common provider credentials in free-text fields", () => {
  const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiJ1c2VyIn0", "signaturePayload123"].join(".");
  const googleKey = ["AIza", "0123456789abcdefghijklmnopqrstuv"].join("");
  const slackToken = ["xoxb", "1234567890", "abcdefghijklmnop"].join("-");
  const stripeKey = ["sk", "live", "1234567890abcdefghijklmnop"].join("_");
  const privateKey = "-----BEGIN PRIVATE KEY-----\nredacted-test-material\n-----END PRIVATE KEY-----";
  assert.throws(
    () => createReservationRequest({ ...reservationInput, productRef: "lookup-" + jwt }),
    /must not contain personal/,
  );
  assert.throws(
    () => createReservationRequest({ ...reservationInput, providerCode: googleKey }),
    /must not contain personal/,
  );
  for (const secret of [slackToken, stripeKey, privateKey]) {
    assert.throws(
      () => createPaymentIntent({ ...paymentInput, description: "Provider " + secret }),
      /must not contain personal/,
    );
  }
});


test("reservation and payment contracts reject long generic secret assignments", () => {
  const secretValue = ["db", "secret", "value1234567890"].join("_");
  assert.throws(
    () => createReservationRequest({ ...reservationInput, productRef: "service_role_key=" + secretValue }),
    /must not contain personal/,
  );
  assert.throws(
    () => createPaymentIntent({ ...paymentInput, description: "database_password=" + secretValue }),
    /must not contain personal/,
  );
});
