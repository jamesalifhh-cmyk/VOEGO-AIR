import test from "node:test";
import assert from "node:assert/strict";
import {
  getOperationsSpecialistInstruction,
  listOperationsSpecialists,
  resolveOperationsSpecialist,
} from "./operations-specialists.mjs";

test("registers six Operations specialists with distinct responsibilities", () => {
  const specialists = listOperationsSpecialists();
  assert.equal(specialists.length, 6);
  assert.equal(new Set(specialists.map((item) => item.id)).size, 6);
  assert.ok(specialists.every((item) => item.name && item.mission && item.responsibilities.length >= 4));
});

test("routes process mapping to the process analyst", () => {
  assert.equal(resolveOperationsSpecialist("Mapear processo, gargalos e procedimento operacional").id, "process_analyst");
});

test("routes workflow automation to the automation architect", () => {
  assert.equal(resolveOperationsSpecialist("Projetar automação de workflow com webhook e retentativas").id, "automation_architect");
});

test("routes SLA and non-conformity analysis to service quality", () => {
  assert.equal(resolveOperationsSpecialist("Revisar SLA, qualidade e não conformidade").id, "service_quality_analyst");
});

test("routes incident response and continuity to incident coordination", () => {
  assert.equal(resolveOperationsSpecialist("Coordenar incidente crítico e plano de continuidade").id, "incident_coordinator");
});

test("routes project delivery and dependencies to project coordination", () => {
  assert.equal(resolveOperationsSpecialist("Organizar cronograma, entregáveis e dependências do projeto").id, "project_coordinator");
});

test("uses Operations manager fallback for ambiguous tasks", () => {
  const result = resolveOperationsSpecialist("Ajudar a organizar o trabalho da equipe");
  assert.equal(result.id, "operations_manager");
  assert.equal(result.confidence, "fallback");
});

test("accepts explicit specialist and rejects unknown identifiers", () => {
  const result = resolveOperationsSpecialist("Planejar a rotina", "automation_architect");
  assert.equal(result.id, "automation_architect");
  assert.equal(result.confidence, "explicit");
  assert.throws(() => resolveOperationsSpecialist("Planejar", "workflow_operator"), /Unknown Operations specialist/);
});

test("validates task input and length", () => {
  assert.throws(() => resolveOperationsSpecialist(""), /non-empty Operations task/);
  assert.throws(() => resolveOperationsSpecialist("x".repeat(5001)), /limited to 5000/);
});

test("Operations instructions enforce verification, least privilege and human approval", () => {
  const instruction = getOperationsSpecialistInstruction("automation_architect");
  assert.match(instruction, /Especialista de Operações: Arquiteto de Automação/);
  assert.match(instruction, /idempotência/);
  assert.match(instruction, /Não execute workflows/);
  assert.match(instruction, /aprovação humana/);
  assert.throws(() => getOperationsSpecialistInstruction("unknown"), /Unknown Operations specialist/);
});
