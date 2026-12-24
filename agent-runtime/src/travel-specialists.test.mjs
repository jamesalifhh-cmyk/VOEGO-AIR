import test from "node:test";
import assert from "node:assert/strict";
import {
  getTravelSpecialistInstruction,
  listTravelSpecialists,
  resolveTravelSpecialist,
} from "./travel-specialists.mjs";

test("registers six Travel specialists with distinct responsibilities", () => {
  const specialists = listTravelSpecialists();
  assert.equal(specialists.length, 6);
  assert.equal(new Set(specialists.map((item) => item.id)).size, 6);
  assert.ok(specialists.every((item) => item.name && item.mission && item.responsibilities.length >= 4));
});

test("routes destination research to the destination researcher", () => {
  assert.equal(resolveTravelSpecialist("Comparar destinos, atrações e sazonalidade").id, "destination_researcher");
});

test("routes multi-day trip planning to the itinerary planner", () => {
  assert.equal(resolveTravelSpecialist("Montar roteiro de sete dias com sequência de passeios").id, "itinerary_planner");
});

test("routes transport and connection questions to the transport analyst", () => {
  assert.equal(resolveTravelSpecialist("Comparar transporte, rotas e conexão no aeroporto").id, "transport_analyst");
});

test("routes hotels and local experiences to lodging analysis", () => {
  assert.equal(resolveTravelSpecialist("Comparar hotel, hospedagem e experiências locais").id, "lodging_experience_analyst");
});

test("routes visa and entry requirements to the documentation analyst", () => {
  assert.equal(resolveTravelSpecialist("Verificar passaporte, visto e requisitos de entrada").id, "travel_requirements_analyst");
});

test("routes destination safety and contingency to the travel risk analyst", () => {
  assert.equal(resolveTravelSpecialist("Avaliar risco, segurança e plano de contingência").id, "travel_risk_analyst");
});

test("uses destination research fallback for ambiguous Travel tasks", () => {
  const result = resolveTravelSpecialist("Preciso de ajuda para organizar uma experiência");
  assert.equal(result.id, "destination_researcher");
  assert.equal(result.confidence, "fallback");
});

test("accepts explicit specialist and rejects unknown identifiers", () => {
  const result = resolveTravelSpecialist("Planejar a viagem", "travel_requirements_analyst");
  assert.equal(result.id, "travel_requirements_analyst");
  assert.equal(result.confidence, "explicit");
  assert.throws(() => resolveTravelSpecialist("Planejar", "ticketing_agent"), /Unknown Travel specialist/);
});

test("validates task input and length", () => {
  assert.throws(() => resolveTravelSpecialist(""), /non-empty Travel task/);
  assert.throws(() => resolveTravelSpecialist("x".repeat(5001)), /limited to 5000/);
});

test("Travel instructions prohibit unverified availability and booking actions", () => {
  const instruction = getTravelSpecialistInstruction("itinerary_planner");
  assert.match(instruction, /Especialista de Viagens: Planejador de Roteiros/);
  assert.match(instruction, /Não invente preço, horário, disponibilidade/);
  assert.match(instruction, /Não confirme passagens, hospedagens/);
  assert.match(instruction, /fontes governamentais e oficiais atuais/);
  assert.throws(() => getTravelSpecialistInstruction("unknown"), /Unknown Travel specialist/);
});
