import test from "node:test";
import assert from "node:assert/strict";
import {
  getFinanceSpecialistInstruction,
  listFinanceSpecialists,
  resolveFinanceSpecialist,
} from "./finance-specialists.mjs";

test("registers six Finance specialists with distinct responsibilities", () => {
  const specialists = listFinanceSpecialists();
  assert.equal(specialists.length, 6);
  assert.equal(new Set(specialists.map((item) => item.id)).size, 6);
  assert.ok(specialists.every((item) => item.name && item.mission && item.responsibilities.length >= 4));
});

test("routes revenue reconciliation and sales analysis to the revenue analyst", () => {
  const result = resolveFinanceSpecialist("Analisar receita líquida, faturamento e reembolsos");
  assert.equal(result.id, "revenue_analyst");
  assert.equal(result.confidence, "keyword");
});

test("routes costs and margins to the cost analyst", () => {
  assert.equal(resolveFinanceSpecialist("Mapear custos fixos, despesas e margem de contribuição").id, "cost_analyst");
});

test("routes budgets and forecasts to FP&A", () => {
  assert.equal(resolveFinanceSpecialist("Criar orçamento, projeção e forecast financeiro").id, "financial_planning");
});

test("routes cash and liquidity work to the cash-flow planner", () => {
  assert.equal(resolveFinanceSpecialist("Projetar fluxo de caixa e capital de giro").id, "cash_flow_planner");
});

test("routes exposure and concentration work to financial risk", () => {
  assert.equal(resolveFinanceSpecialist("Avaliar risco financeiro e exposição cambial").id, "financial_risk_analyst");
});

test("uses controller fallback for ambiguous Finance tasks", () => {
  const result = resolveFinanceSpecialist("Analisar o cenário financeiro da empresa");
  assert.equal(result.id, "financial_controller");
  assert.equal(result.confidence, "fallback");
});

test("accepts an explicit specialist and rejects unknown identifiers", () => {
  const result = resolveFinanceSpecialist("Revisar o fechamento", "financial_risk_analyst");
  assert.equal(result.id, "financial_risk_analyst");
  assert.equal(result.confidence, "explicit");
  assert.throws(() => resolveFinanceSpecialist("Revisar", "treasury_manager"), /Unknown Finance specialist/);
});

test("validates Finance task input and length", () => {
  assert.throws(() => resolveFinanceSpecialist(""), /non-empty Finance task/);
  assert.throws(() => resolveFinanceSpecialist("x".repeat(5001)), /limited to 5000/);
});

test("Finance specialist instructions preserve financial and operational safeguards", () => {
  const instruction = getFinanceSpecialistInstruction("cash_flow_planner");
  assert.match(instruction, /Especialista de Finanças: Planejador de Fluxo de Caixa/);
  assert.match(instruction, /valores realizados, valores previstos e hipóteses/);
  assert.match(instruction, /Não execute pagamentos, transferências/);
  assert.match(instruction, /Não some moedas, contas, períodos/);
  assert.throws(() => getFinanceSpecialistInstruction("unknown"), /Unknown Finance specialist/);
});
