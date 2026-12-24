import test from "node:test";
import assert from "node:assert/strict";
import {
  createServiceCasePlan,
  listServiceCaseRules,
} from "./service-case-routing.mjs";
import { runCli } from "./runner.mjs";

test("routes travel disruption through support and travel risk specialists", () => {
  const plan = createServiceCasePlan({ request: "Meu voo foi cancelado e perdi a conexão." });
  assert.equal(plan.status, "plan_ready");
  assert.equal(plan.caseType, "travel_disruption");
  assert.equal(plan.urgency, "high");
  assert.deepEqual(plan.steps.map((step) => [step.department, step.specialistId]), [
    ["customer_support", "disruption_support"],
    ["travel", "travel_risk_analyst"],
  ]);
  assert.equal(plan.requiresHumanTriage, true);
});

test("routes booking requests through support before travel analysis", () => {
  const plan = createServiceCasePlan({ request: "Preciso de ajuda com minha reserva de hotel." });
  assert.equal(plan.caseType, "booking_support");
  assert.deepEqual(plan.steps.map((step) => step.department), ["customer_support", "travel"]);
  assert.equal(plan.bookingOrPaymentAuthorized, false);
});

test("routes refunds through customer support and finance without authorizing payment", () => {
  const plan = createServiceCasePlan({ request: "Quero solicitar reembolso de um pagamento duplicado." });
  assert.equal(plan.caseType, "refund_or_payment");
  assert.deepEqual(plan.steps.map((step) => step.department), ["customer_support", "finance"]);
  assert.equal(plan.externalActionsAuthorized, false);
  assert.equal(plan.bookingOrPaymentAuthorized, false);
});

test("routes itinerary planning to Travel only", () => {
  const plan = createServiceCasePlan({ request: "Quero planejar uma viagem e montar um roteiro." });
  assert.equal(plan.caseType, "travel_planning");
  assert.deepEqual(plan.steps.map((step) => step.department), ["travel"]);
});

test("ambiguous requests are sent to human triage rather than guessed", () => {
  const plan = createServiceCasePlan({ request: "Preciso de ajuda." });
  assert.equal(plan.caseType, "general_or_ambiguous");
  assert.equal(plan.requiresHumanTriage, true);
  assert.deepEqual(plan.steps.map((step) => step.specialistId), ["support_triage"]);
});

test("critical urgency always requires human triage", () => {
  const plan = createServiceCasePlan({ request: "Preciso de ajuda com uma reserva.", urgency: "critical" });
  assert.equal(plan.urgency, "critical");
  assert.equal(plan.requiresHumanTriage, true);
});

test("all planned steps require approval before external actions", () => {
  const plan = createServiceCasePlan({ request: "Meu voo foi cancelado." });
  assert.ok(plan.steps.every((step) => step.approvalRequiredBeforeExternalAction));
  assert.equal(plan.customerMessagesAuthorized, false);
  assert.equal(plan.sourceRequestStored, false);
});

test("rejects empty, oversized and invalid urgency inputs", () => {
  assert.throws(() => createServiceCasePlan({ request: " " }), /non-empty/);
  assert.throws(() => createServiceCasePlan({ request: "x".repeat(5001) }), /limited to 5000/);
  assert.throws(() => createServiceCasePlan({ request: "Preciso de ajuda", urgency: "urgent" }), /Urgency must be/);
});

test("rule catalog exposes bounded routing metadata only", () => {
  const rules = listServiceCaseRules();
  assert.equal(rules.length, 5);
  assert.ok(rules.every((rule) => rule.departments.length > 0 && rule.specialists.length > 0));
  assert.equal(JSON.stringify(rules).includes("patterns"), false);
});

test("CLI service case planning works without paid model approval", async () => {
  const result = await runCli([
    "--task", "Meu voo foi cancelado e perdi a conexão.",
    "--plan-service-case",
  ], {
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "false" },
  });
  assert.equal(result.status, "plan_ready");
  assert.equal(result.caseType, "travel_disruption");
  assert.equal(result.steps.length, 2);
});

test("emergency language escalates to human triage even without a matching rule", () => {
  const plan = createServiceCasePlan({ request: "Estou em perigo imediato e preciso de socorro." });
  assert.equal(plan.urgency, "high");
  assert.equal(plan.requiresHumanTriage, true);
  assert.equal(plan.caseType, "general_or_ambiguous");
});

test("overlapping request categories are not guessed", () => {
  const plan = createServiceCasePlan({ request: "Quero cancelar e pedir reembolso." });
  assert.equal(plan.caseType, "general_or_ambiguous");
  assert.equal(plan.requiresHumanTriage, true);
  assert.deepEqual(plan.steps.map((step) => step.specialistId), ["support_triage"]);
});

test("explicit normal urgency cannot downgrade emergency signals", () => {
  const plan = createServiceCasePlan({
    request: "Estou em perigo imediato e preciso de socorro.",
    urgency: "normal",
  });
  assert.equal(plan.urgency, "high");
  assert.equal(plan.requiresHumanTriage, true);
});
