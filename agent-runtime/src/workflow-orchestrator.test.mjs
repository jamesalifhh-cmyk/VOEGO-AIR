import test from "node:test";
import assert from "node:assert/strict";
import { runDepartmentWorkflow } from "./workflow-orchestrator.mjs";

test("executes up to eight department tasks sequentially and aggregates usage", async () => {
  const order = [];
  const specialistIds = { research: "source_verifier", marketing: "copywriter", finance: "financial_controller" };
  const tasks = [
    { department: "research", task: "Pesquisar mercado" },
    { department: "marketing", task: "Preparar campanha" },
    { department: "finance", task: "Calcular orçamento" },
  ];
  const result = await runDepartmentWorkflow({
    tasks,
    executeTask: async (task, context) => {
      order.push([task.department, context.index]);
      return { status: "completed", specialistId: specialistIds[task.department], result: `Concluído: ${task.department}`, usage: { input_tokens: 10, output_tokens: 2, api_key: "must-not-leak", other: { nested: true } } };
    },
  });
  assert.deepEqual(order, [["research", 0], ["marketing", 1], ["finance", 2]]);
  assert.equal(result.status, "completed");
  assert.equal(result.completedSteps, 3);
  assert.deepEqual(result.usage, { input_tokens: 30, output_tokens: 6 });
  assert.deepEqual(result.steps.map((step) => step.specialistId), ["source_verifier", "copywriter", "financial_controller"]);
});

test("stops immediately when a department requires approval", async () => {
  const executed = [];
  const result = await runDepartmentWorkflow({
    tasks: [
      { department: "engineering", task: "Preparar alteração" },
      { department: "operations", task: "Aplicar alteração" },
    ],
    executeTask: async (task) => {
      executed.push(task.department);
      return task.department === "engineering"
        ? { status: "approval_required", message: "Aprovação necessária." }
        : { status: "completed" };
    },
  });
  assert.deepEqual(executed, ["engineering"]);
  assert.equal(result.status, "approval_required");
  assert.equal(result.completedSteps, 0);
  assert.equal(result.steps.length, 1);
});

test("stops after a failed task without running later departments", async () => {
  const executed = [];
  const result = await runDepartmentWorkflow({
    tasks: [
      { department: "research", task: "Pesquisar" },
      { department: "legal", task: "Revisar" },
      { department: "finance", task: "Calcular" },
    ],
    executeTask: async (task) => {
      executed.push(task.department);
      if (task.department === "legal") throw new Error("private connector detail");
      return { status: "completed", result: "ok" };
    },
  });
  assert.deepEqual(executed, ["research", "legal"]);
  assert.equal(result.status, "failed");
  assert.doesNotMatch(JSON.stringify(result), /private connector detail/);
});

test("honors cancellation before accepting a department result", async () => {
  const controller = new AbortController();
  const executed = [];
  const result = await runDepartmentWorkflow({
    tasks: [
      { department: "research", task: "Pesquisar" },
      { department: "marketing", task: "Criar conteúdo" },
    ],
    signal: controller.signal,
    executeTask: async (task) => {
      executed.push(task.department);
      controller.abort();
      return { status: "completed", result: "ok" };
    },
  });
  assert.deepEqual(executed, ["research"]);
  assert.equal(result.status, "cancelled");
  assert.equal(result.completedSteps, 0);
  assert.equal(result.steps.length, 0);
});

test("reports cancellation rather than failure when an active department is aborted", async () => {
  const controller = new AbortController();
  const result = await runDepartmentWorkflow({
    tasks: [{ department: "research", task: "Pesquisar" }, { department: "marketing", task: "Planejar" }],
    signal: controller.signal,
    executeTask: async () => {
      controller.abort(new Error("Cancelled"));
      throw controller.signal.reason;
    },
  });
  assert.equal(result.status, "cancelled");
  assert.equal(result.completedSteps, 0);
  assert.equal(result.steps.length, 0);
});

test("rejects more than eight tasks, unknown departments and extra properties", async () => {
  const eight = Array.from({ length: 8 }, () => ({ department: "research", task: "Pesquisar" }));
  await assert.rejects(runDepartmentWorkflow({ tasks: [...eight, { department: "research", task: "Pesquisar" }], executeTask: async () => ({}) }), /between 1 and 8/);
  await assert.rejects(runDepartmentWorkflow({ tasks: [{ department: "sales", task: "Vender" }], executeTask: async () => ({}) }), /unknown department/);
  await assert.rejects(runDepartmentWorkflow({ tasks: [{ department: "research", task: "Pesquisar", extra: true }], executeTask: async () => ({}) }), /only department and task/);
});

test("rejects invalid task text and oversized result payloads safely", async () => {
  await assert.rejects(runDepartmentWorkflow({ tasks: [{ department: "research", task: " " }], executeTask: async () => ({}) }), /1–5000 characters/);
  const result = await runDepartmentWorkflow({
    tasks: [{ department: "research", task: "Pesquisar" }],
    executeTask: async () => ({ status: "completed", result: "x".repeat(12_001) }),
  });
  assert.equal(result.status, "halted");
  assert.equal(result.steps[0].status, "result_too_large");
});


test("settles an active department immediately when its signal aborts", async () => {
  const controller = new AbortController();
  const executed = [];
  const pending = runDepartmentWorkflow({
    tasks: [
      { department: "research", task: "Pesquisar" },
      { department: "marketing", task: "Planejar campanha" },
    ],
    signal: controller.signal,
    executeTask: async (task) => {
      executed.push(task.department);
      return new Promise(() => {});
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort(new Error("Cancel the active department."));
  const result = await pending;
  assert.deepEqual(executed, ["research"]);
  assert.equal(result.status, "cancelled");
  assert.equal(result.completedSteps, 0);
  assert.equal(result.steps.length, 0);
});
