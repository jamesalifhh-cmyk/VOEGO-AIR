import test from "node:test";
import assert from "node:assert/strict";
import { createDepartmentPlan, parseDepartmentPlan } from "./workflow-planner.mjs";

test("parses an ordered plan using only official departments", () => {
  const tasks = parseDepartmentPlan(JSON.stringify({
    tasks: [
      { department: "research", task: "Mapear concorrentes" },
      { department: "marketing", task: "Preparar posicionamento" },
      { department: "finance", task: "Estimar orçamento" },
    ],
  }));
  assert.deepEqual(tasks.map((task) => task.department), ["research", "marketing", "finance"]);
});

test("rejects malformed JSON, extra fields, repeated departments and unknown departments", () => {
  assert.throws(() => parseDepartmentPlan("not-json"), /strict JSON/);
  assert.throws(() => parseDepartmentPlan(JSON.stringify({ tasks: [], extra: true })), /only a tasks array/);
  assert.throws(() => parseDepartmentPlan(JSON.stringify({ tasks: [{ department: "research", task: "A" }, { department: "research", task: "B" }] })), /unknown or repeated/);
  assert.throws(() => parseDepartmentPlan(JSON.stringify({ tasks: [{ department: "sales", task: "Sell" }] })), /unknown or repeated/);
});

test("enforces task count, task length and official maximum", () => {
  assert.throws(() => parseDepartmentPlan(JSON.stringify({ tasks: [] })), /between 1 and 4/);
  assert.throws(() => parseDepartmentPlan(JSON.stringify({ tasks: Array.from({ length: 5 }, (_, i) => ({ department: ["research", "finance", "marketing", "legal", "travel"][i], task: "Task" })) })), /between 1 and 4/);
  assert.throws(() => parseDepartmentPlan(JSON.stringify({ tasks: [{ department: "research", task: "x".repeat(5001) }] })), /1–5000/);
  assert.throws(() => parseDepartmentPlan(JSON.stringify({ tasks: [{ department: "research", task: "A" }] }), { maxDepartments: 9 }), /between 1 and 8/);
});

test("asks the model for a strict plan and returns only validated tasks", async () => {
  let request;
  const result = await createDepartmentPlan({
    task: "Planejar entrada em um novo mercado",
    maxDepartments: 3,
    client: { createMessage: async (payload) => {
      request = payload;
      return {
        text: JSON.stringify({ tasks: [{ department: "research", task: "Pesquisar mercado e concorrentes" }, { department: "finance", task: "Estimar custos e receitas" }] }),
        model: "mock",
        usage: { input_tokens: 9, output_tokens: 6, api_key: "must-not-leak" },
      };
    } },
  });
  assert.match(request.system, /JSON válido/);
  assert.equal(result.tasks.length, 2);
  assert.equal(result.model, "mock");
  assert.deepEqual(result.usage, { input_tokens: 9, output_tokens: 6 });
  assert.doesNotMatch(JSON.stringify(result), /must-not-leak/);
});

test("does not accept a planner without a model client", async () => {
  await assert.rejects(createDepartmentPlan({ task: "Planejar" }), /model client/);
});

test("passes cancellation signal to the planner provider call", async () => {
  const controller = new AbortController();
  let receivedSignal;
  const result = await createDepartmentPlan({
    task: "Planejar operação",
    signal: controller.signal,
    client: { createMessage: async ({ signal }) => {
      receivedSignal = signal;
      return { text: JSON.stringify({ tasks: [{ department: "operations", task: "Mapear processos" }] }) };
    } },
  });
  assert.equal(receivedSignal, controller.signal);
  assert.equal(result.tasks[0].department, "operations");
});

test("does not invoke the planner when cancellation already happened", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await assert.rejects(createDepartmentPlan({
    task: "Planejar operação",
    signal: controller.signal,
    client: { createMessage: async () => { calls += 1; return { text: "{}" }; } },
  }), /aborted/);
  assert.equal(calls, 0);
});
