import test from "node:test";
import assert from "node:assert/strict";
import {
  getLegalSpecialistInstruction,
  listLegalSpecialists,
  resolveLegalSpecialist,
} from "./legal-specialists.mjs";

test("registers six Legal specialists with distinct responsibilities", () => {
  const specialists = listLegalSpecialists();
  assert.equal(specialists.length, 6);
  assert.equal(new Set(specialists.map((item) => item.id)).size, 6);
  assert.ok(specialists.every((item) => item.name && item.mission && item.responsibilities.length >= 4));
});

test("routes contract clauses and termination questions to the contract analyst", () => {
  assert.equal(resolveLegalSpecialist("Revisar cláusulas contratuais e rescisão").id, "contract_analyst");
});

test("routes LGPD and personal-data questions to privacy analysis", () => {
  assert.equal(resolveLegalSpecialist("Avaliar LGPD, consentimento e tratamento de dados pessoais").id, "privacy_analyst");
});

test("routes internal controls and obligations to compliance", () => {
  assert.equal(resolveLegalSpecialist("Mapear obrigações de compliance e controles internos").id, "compliance_analyst");
});

test("routes refunds and consumer offers to consumer-policy analysis", () => {
  assert.equal(resolveLegalSpecialist("Revisar política de reembolso e oferta ao consumidor").id, "consumer_policy_analyst");
});

test("routes approvals and segregation of duties to corporate governance", () => {
  assert.equal(resolveLegalSpecialist("Definir alçadas, aprovação e segregação de funções").id, "corporate_governance_analyst");
});

test("routes statutes and regulatory validity to regulatory research", () => {
  assert.equal(resolveLegalSpecialist("Pesquisar legislação, regulamento e vigência").id, "regulatory_researcher");
});

test("uses regulatory research fallback for ambiguous legal tasks", () => {
  const result = resolveLegalSpecialist("Preciso entender um assunto da empresa");
  assert.equal(result.id, "regulatory_researcher");
  assert.equal(result.confidence, "fallback");
});

test("accepts explicit specialist and rejects unknown identifiers", () => {
  const result = resolveLegalSpecialist("Analisar documento", "privacy_analyst");
  assert.equal(result.id, "privacy_analyst");
  assert.equal(result.confidence, "explicit");
  assert.throws(() => resolveLegalSpecialist("Analisar", "legal_counsel"), /Unknown Legal specialist/);
});

test("validates task input and length", () => {
  assert.throws(() => resolveLegalSpecialist(""), /non-empty Legal task/);
  assert.throws(() => resolveLegalSpecialist("x".repeat(5001)), /limited to 5000/);
});

test("Legal instructions require sources, jurisdiction and professional review", () => {
  const instruction = getLegalSpecialistInstruction("contract_analyst");
  assert.match(instruction, /não como advogado/);
  assert.match(instruction, /jurisdição, data, vigência, fonte oficial/);
  assert.match(instruction, /Não assine, aceite, negocie/);
  assert.match(instruction, /revisão profissional apropriada/);
  assert.throws(() => getLegalSpecialistInstruction("unknown"), /Unknown Legal specialist/);
});
