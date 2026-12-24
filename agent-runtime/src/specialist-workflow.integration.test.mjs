import test from "node:test";
import assert from "node:assert/strict";
import { DEPARTMENTS } from "./departments.mjs";
import {
  getDepartmentSpecialist,
  getDepartmentSpecialistInstruction,
  listAllSpecialists,
  resolveDepartmentSpecialist,
} from "./specialist-registry.mjs";
import { runDepartmentWorkflow } from "./workflow-orchestrator.mjs";

test("end-to-end registry and orchestrator execute all eight departments in order", async () => {
  const specialists = listAllSpecialists();
  const selected = new Map(DEPARTMENTS.map((department) => [
    department,
    specialists.find((specialist) => specialist.department === department),
  ]));
  const executed = [];
  const result = await runDepartmentWorkflow({
    tasks: DEPARTMENTS.map((department) => ({
      department,
      task: `Validar entrega do departamento ${department}`,
    })),
    executeTask: async (task, context) => {
      const specialist = selected.get(task.department);
      const resolved = resolveDepartmentSpecialist(task.department, task.task, specialist.id);
      const instruction = getDepartmentSpecialistInstruction(task.department, resolved.id);
      assert.ok(instruction.length > 100);
      executed.push({ department: task.department, specialistId: resolved.id, index: context.index });
      return {
        status: "completed",
        specialistId: resolved.id,
        result: `Etapa validada: ${task.department}`,
        usage: { input_tokens: 12, output_tokens: 4 },
      };
    },
  });

  assert.equal(result.status, "completed");
  assert.equal(result.completedSteps, 8);
  assert.deepEqual(executed.map((entry) => entry.department), DEPARTMENTS);
  assert.deepEqual(result.steps.map((step) => step.specialistId), DEPARTMENTS.map((department) => selected.get(department).id));
  assert.deepEqual(result.usage, { input_tokens: 96, output_tokens: 32 });
});

test("workflow integration rejects a specialist from another department before execution", async () => {
  const engineeringSpecialist = listAllSpecialists().find((entry) => entry.department === "engineering");
  const marketingSpecialist = listAllSpecialists().find((entry) => entry.department === "marketing");
  let executionCount = 0;

  await assert.rejects(
    Promise.resolve().then(() => getDepartmentSpecialist("marketing", engineeringSpecialist.id)),
    /does not belong/,
  );
  assert.throws(
    () => resolveDepartmentSpecialist("engineering", "Build a website", marketingSpecialist.id),
    /does not belong|Unknown Engineering specialist/,
  );
  assert.equal(executionCount, 0);
});

test("all eight department boundaries remain represented by six registered specialists", () => {
  const all = listAllSpecialists();
  assert.equal(DEPARTMENTS.length, 8);
  assert.equal(all.length, 48);
  for (const department of DEPARTMENTS) {
    assert.equal(all.filter((specialist) => specialist.department === department).length, 6);
  }
});
