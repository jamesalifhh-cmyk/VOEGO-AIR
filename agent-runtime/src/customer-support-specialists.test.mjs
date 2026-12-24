import test from "node:test";
import assert from "node:assert/strict";
import {
  getCustomerSupportSpecialistInstruction,
  listCustomerSupportSpecialists,
  resolveCustomerSupportSpecialist,
} from "./customer-support-specialists.mjs";

test("registers six Customer Support specialists with distinct responsibilities", () => {
  const specialists = listCustomerSupportSpecialists();
  assert.equal(specialists.length, 6);
  assert.equal(new Set(specialists.map((item) => item.id)).size, 6);
  assert.ok(specialists.every((item) => item.name && item.mission && item.responsibilities.length >= 4));
});

test("routes booking requests to the booking specialist", () => {
  assert.equal(resolveCustomerSupportSpecialist("Ajudar a confirmar reserva de hotel").id, "booking_support");
});

test("routes changes and cancellations to the change specialist", () => {
  assert.equal(resolveCustomerSupportSpecialist("Preciso remarcar e cancelar a reserva antiga").id, "changes_cancellations");
});

test("routes refunds and duplicate charges to the billing specialist", () => {
  assert.equal(resolveCustomerSupportSpecialist("Solicitar reembolso de cobrança duplicada").id, "refunds_billing");
});

test("routes travel disruptions to the disruption specialist", () => {
  assert.equal(resolveCustomerSupportSpecialist("Meu voo teve atraso e perdi a conexão").id, "disruption_support");
});

test("routes satisfaction and feedback to Customer Success", () => {
  assert.equal(resolveCustomerSupportSpecialist("Analisar feedback e satisfação no pós-venda").id, "customer_success");
});

test("uses triage fallback for ambiguous support requests", () => {
  const result = resolveCustomerSupportSpecialist("Preciso de ajuda com uma dúvida");
  assert.equal(result.id, "support_triage");
  assert.equal(result.confidence, "fallback");
});

test("accepts explicit specialist and rejects unknown identifiers", () => {
  const result = resolveCustomerSupportSpecialist("Preciso de ajuda", "booking_support");
  assert.equal(result.id, "booking_support");
  assert.equal(result.confidence, "explicit");
  assert.throws(() => resolveCustomerSupportSpecialist("Ajuda", "refund_manager"), /Unknown Customer Support specialist/);
});

test("validates task input and length", () => {
  assert.throws(() => resolveCustomerSupportSpecialist(""), /non-empty Customer Support task/);
  assert.throws(() => resolveCustomerSupportSpecialist("x".repeat(5001)), /limited to 5000/);
});

test("support instructions prohibit unapproved bookings, payments and disclosure of credentials", () => {
  const instruction = getCustomerSupportSpecialistInstruction("booking_support");
  assert.match(instruction, /Especialista de Atendimento: Especialista em Reservas/);
  assert.match(instruction, /Não reserve, altere, cancele/);
  assert.match(instruction, /Não solicite senhas/);
  assert.match(instruction, /processo de verificação de identidade/);
  assert.throws(() => getCustomerSupportSpecialistInstruction("unknown"), /Unknown Customer Support specialist/);
});
