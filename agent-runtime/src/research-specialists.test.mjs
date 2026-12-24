import test from "node:test";
import assert from "node:assert/strict";
import {
  getResearchSpecialistInstruction,
  listResearchSpecialists,
  resolveResearchSpecialist,
} from "./research-specialists.mjs";

test("registers six Research specialists with distinct responsibilities", () => {
  const specialists = listResearchSpecialists();
  assert.equal(specialists.length, 6);
  assert.equal(new Set(specialists.map((item) => item.id)).size, 6);
  assert.ok(specialists.every((item) => item.name && item.mission && item.responsibilities.length >= 4));
});

test("routes market sizing and demand analysis to market research", () => {
  assert.equal(resolveResearchSpecialist("Estimar tamanho de mercado, segmentos e demanda").id, "market_researcher");
});

test("routes competitor benchmarking to competitor analysis", () => {
  assert.equal(resolveResearchSpecialist("Fazer benchmark de concorrentes e posicionamento").id, "competitor_analyst");
});

test("routes dataset and statistical analysis to the data analyst", () => {
  assert.equal(resolveResearchSpecialist("Analisar dataset, estatística e distribuição dos dados").id, "data_analyst");
});

test("routes fact checking and citations to source verification", () => {
  assert.equal(resolveResearchSpecialist("Verificar fontes, evidências e citações").id, "source_verifier");
});

test("routes emerging market signals to trend analysis", () => {
  assert.equal(resolveResearchSpecialist("Identificar tendências e sinais emergentes do mercado").id, "trend_analyst");
});

test("routes executive research reports to synthesis", () => {
  assert.equal(resolveResearchSpecialist("Produzir síntese executiva e dossiê de pesquisa").id, "research_synthesizer");
});

test("uses research synthesis fallback for ambiguous tasks", () => {
  const result = resolveResearchSpecialist("Preciso entender melhor este assunto");
  assert.equal(result.id, "research_synthesizer");
  assert.equal(result.confidence, "fallback");
});

test("accepts explicit specialist and rejects unknown identifiers", () => {
  const result = resolveResearchSpecialist("Pesquisar um tema", "source_verifier");
  assert.equal(result.id, "source_verifier");
  assert.equal(result.confidence, "explicit");
  assert.throws(() => resolveResearchSpecialist("Pesquisar", "data_scientist"), /Unknown Research specialist/);
});

test("validates task input and length", () => {
  assert.throws(() => resolveResearchSpecialist(""), /non-empty Research task/);
  assert.throws(() => resolveResearchSpecialist("x".repeat(5001)), /limited to 5000/);
});

test("Research instructions require traceable sources and distinguish correlation from causality", () => {
  const instruction = getResearchSpecialistInstruction("data_analyst");
  assert.match(instruction, /pergunta, escopo, período/);
  assert.match(instruction, /correlação como causalidade/);
  assert.match(instruction, /Não invente fontes, citações, números/);
  assert.match(instruction, /vieses e limitações/);
  assert.throws(() => getResearchSpecialistInstruction("unknown"), /Unknown Research specialist/);
});
