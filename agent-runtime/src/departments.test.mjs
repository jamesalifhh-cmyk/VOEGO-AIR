import test from "node:test";
import assert from "node:assert/strict";
import { DEPARTMENTS, getDepartmentGitHubTools, getDepartmentInstruction, routeDepartment } from "./departments.mjs";

test("registers all eight official departments", () => assert.equal(DEPARTMENTS.length, 8));
test("routes engineering tasks", () => assert.equal(routeDepartment("Corrigir um bug no site").department, "engineering"));
test("routes finance tasks", () => assert.equal(routeDepartment("Analisar custos e receitas").department, "finance"));
test("routes marketing tasks", () => assert.equal(routeDepartment("Criar uma campanha de marketing").department, "marketing"));
test("routes customer support tasks", () => assert.equal(routeDepartment("Responder uma solicitação de cliente").department, "customer_support"));
test("routes travel tasks", () => assert.equal(routeDepartment("Pesquisar destinos para uma viagem").department, "travel"));
test("routes legal tasks", () => assert.equal(routeDepartment("Revisar contrato e obrigações jurídicas").department, "legal"));
test("routes operations tasks", () => assert.equal(routeDepartment("Criar automação de processo operacional").department, "operations"));
test("routes research tasks", () => assert.equal(routeDepartment("Pesquisar concorrentes e mercado").department, "research"));
test("uses explicit department selection when provided", () => assert.deepEqual(routeDepartment("Qualquer tarefa", "legal"), { department: "legal", confidence: "explicit" }));
test("falls back safely when intent is ambiguous", () => assert.deepEqual(routeDepartment("Olá"), { department: "research", confidence: "fallback" }));
test("rejects invalid department names", () => assert.throws(() => routeDepartment("Teste", "sales"), /not one of the eight official departments/));

test("provides a non-empty operating instruction for every department", () => {
  for (const department of DEPARTMENTS) {
    assert.ok(getDepartmentInstruction(department).length > 30);
  }
});

test("rejects instructions for unknown departments", () => {
  assert.throws(() => getDepartmentInstruction("sales"), /not one of the eight official departments/);
});

test("limits GitHub tool access by department", () => {
  assert.equal(getDepartmentGitHubTools("engineering").length, 5);
  assert.equal(getDepartmentGitHubTools("engineering").includes("github_review_change_proposal"), true);
  assert.equal(getDepartmentGitHubTools("operations").length, 4);
  assert.equal(getDepartmentGitHubTools("operations").includes("github_review_change_proposal"), false);
  assert.equal(getDepartmentGitHubTools("research").length, 3);
  assert.equal(getDepartmentGitHubTools("research").includes("github_review_change_proposal"), false);
  for (const department of ["finance", "marketing", "customer_support", "travel", "legal"]) {
    assert.deepEqual(getDepartmentGitHubTools(department), []);
  }
  assert.throws(() => getDepartmentGitHubTools("sales"), /not one of the eight official departments/);
});
