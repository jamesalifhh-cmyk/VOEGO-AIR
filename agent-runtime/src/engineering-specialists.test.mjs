import test from "node:test";
import assert from "node:assert/strict";
import {
  getEngineeringSpecialistInstruction,
  listEngineeringSpecialists,
  resolveEngineeringSpecialist,
} from "./engineering-specialists.mjs";

test("registers six Engineering specialists with distinct responsibilities", () => {
  const specialists = listEngineeringSpecialists();
  assert.equal(specialists.length, 6);
  assert.equal(new Set(specialists.map((item) => item.id)).size, 6);
  assert.ok(specialists.every((item) => item.name && item.mission && item.responsibilities.length >= 4));
});

test("routes architecture and scalability work to the systems architect", () => {
  assert.equal(resolveEngineeringSpecialist("Revisar arquitetura de sistemas e escalabilidade").id, "systems_architect");
});

test("routes UI and accessibility work to the frontend engineer", () => {
  assert.equal(resolveEngineeringSpecialist("Melhorar interface responsiva e acessibilidade do frontend").id, "frontend_engineer");
});

test("routes APIs and persistence to the backend engineer", () => {
  assert.equal(resolveEngineeringSpecialist("Projetar backend, API e banco de dados").id, "backend_engineer");
});

test("routes regression and coverage work to QA", () => {
  assert.equal(resolveEngineeringSpecialist("Investigar bug, testes de regressão e cobertura QA").id, "qa_engineer");
});

test("routes GitHub Actions and pipelines to DevOps", () => {
  assert.equal(resolveEngineeringSpecialist("Corrigir pipeline CI/CD no GitHub Actions").id, "devops_engineer");
});

test("routes threat and secret management to Security", () => {
  assert.equal(resolveEngineeringSpecialist("Revisar segurança, vulnerabilidade e gestão de segredos").id, "security_engineer");
});

test("uses systems architecture fallback for ambiguous Engineering tasks", () => {
  const result = resolveEngineeringSpecialist("Ajudar a melhorar a solução técnica");
  assert.equal(result.id, "systems_architect");
  assert.equal(result.confidence, "fallback");
});

test("accepts explicit specialist and rejects unknown identifiers", () => {
  const result = resolveEngineeringSpecialist("Corrigir uma falha", "qa_engineer");
  assert.equal(result.id, "qa_engineer");
  assert.equal(result.confidence, "explicit");
  assert.throws(() => resolveEngineeringSpecialist("Corrigir", "platform_operator"), /Unknown Engineering specialist/);
});

test("validates task input and length", () => {
  assert.throws(() => resolveEngineeringSpecialist(""), /non-empty Engineering task/);
  assert.throws(() => resolveEngineeringSpecialist("x".repeat(5001)), /limited to 5000/);
});

test("Engineering instructions require complete code, tests and production approval", () => {
  const instruction = getEngineeringSpecialistInstruction("frontend_engineer");
  assert.match(instruction, /implementações completas/);
  assert.match(instruction, /Não faça merge, deploy, publicação/);
  assert.match(instruction, /Não declare build, teste/);
  assert.match(instruction, /acessibilidade, responsividade/);
  assert.throws(() => getEngineeringSpecialistInstruction("unknown"), /Unknown Engineering specialist/);
});
