import { DEPARTMENTS } from "./departments.mjs";

const MAX_WORKFLOW_STEPS = 8;
const MAX_TASK_CHARACTERS = 5_000;
const MAX_STEP_RESULT_CHARACTERS = 12_000;
const USAGE_FIELDS = new Set(["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"]);

function validateTasks(tasks) {
  if (!Array.isArray(tasks) || tasks.length < 1 || tasks.length > MAX_WORKFLOW_STEPS) {
    throw new RangeError("A workflow must contain between 1 and 8 department tasks.");
  }
  return tasks.map((task, index) => {
    if (!task || typeof task !== "object" || Array.isArray(task)) throw new TypeError(`Workflow task ${index + 1} must be an object.`);
    if (Object.keys(task).some((key) => !["department", "task"].includes(key)) || Object.keys(task).length !== 2) {
      throw new TypeError(`Workflow task ${index + 1} must contain only department and task.`);
    }
    if (!DEPARTMENTS.includes(task.department)) throw new RangeError(`Workflow task ${index + 1} has an unknown department.`);
    if (typeof task.task !== "string" || !task.task.trim() || task.task.length > MAX_TASK_CHARACTERS) {
      throw new TypeError(`Workflow task ${index + 1} must contain 1–5000 characters.`);
    }
    return Object.freeze({ department: task.department, task: task.task.trim() });
  });
}

async function executeWithCancellation(executeTask, task, context, signal) {
  if (!signal) return executeTask(task, context);
  if (signal.aborted) throw signal.reason ?? new Error("Operation aborted.");
  let rejectAbort;
  const aborted = new Promise((_, reject) => { rejectAbort = reject; });
  const onAbort = () => rejectAbort(signal.reason ?? new Error("Operation aborted."));
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    return await Promise.race([
      Promise.resolve().then(() => executeTask(task, context)),
      aborted,
    ]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

function safeStep(step, index) {
  let serialized;
  try { serialized = JSON.stringify(step) ?? "null"; } catch { serialized = ""; }
  if (serialized.length === 0 || serialized.length > MAX_STEP_RESULT_CHARACTERS) {
    return {
      index,
      department: step.department,
      status: "result_too_large",
      message: "A resposta desta etapa excedeu o limite de 12000 caracteres.",
    };
  }
  return { index, ...step };
}

function aggregateUsage(steps) {
  const usage = {};
  for (const step of steps) {
    if (!step.usage || typeof step.usage !== "object") continue;
    for (const [key, value] of Object.entries(step.usage)) {
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) usage[key] = (usage[key] ?? 0) + value;
    }
  }
  return Object.keys(usage).length ? usage : null;
}

export async function runDepartmentWorkflow({ tasks, executeTask, signal } = {}) {
  const validatedTasks = validateTasks(tasks);
  if (typeof executeTask !== "function") throw new TypeError("executeTask must be a function.");

  const results = [];
  for (let index = 0; index < validatedTasks.length; index += 1) {
    if (signal?.aborted) {
      return {
        status: "cancelled",
        completedSteps: results.length,
        totalSteps: validatedTasks.length,
        steps: results,
        usage: aggregateUsage(results),
      };
    }

    const task = validatedTasks[index];
    let result;
    try {
      result = await executeWithCancellation(executeTask, task, { index, signal }, signal);
    } catch (error) {
      if (signal?.aborted) {
        return { status: "cancelled", completedSteps: index, totalSteps: validatedTasks.length, steps: results, usage: aggregateUsage(results) };
      }
      const budgetExceeded = error?.name === "ModelCallBudgetError";
      results.push({
        index: index + 1,
        department: task.department,
        status: budgetExceeded ? "budget_exceeded" : "failed",
        message: budgetExceeded
          ? "O limite global de chamadas de modelo foi atingido; as próximas etapas não foram executadas."
          : "A etapa falhou; o fluxo foi interrompido sem expor detalhes internos.",
      });
      return {
        status: budgetExceeded ? "budget_exceeded" : "failed",
        completedSteps: index,
        totalSteps: validatedTasks.length,
        steps: results,
        usage: aggregateUsage(results),
      };
    }

    if (!result || typeof result !== "object" || Array.isArray(result)) {
      results.push({ index: index + 1, department: task.department, status: "failed", message: "A etapa retornou um resultado inválido." });
      return { status: "failed", completedSteps: index, totalSteps: validatedTasks.length, steps: results, usage: aggregateUsage(results) };
    }

    const step = safeStep({
      department: task.department,
      status: typeof result.status === "string" ? result.status : "completed",
      ...(typeof result.specialistId === "string" && /^[a-z][a-z0-9_]{1,63}$/.test(result.specialistId)
        ? { specialistId: result.specialistId }
        : {}),
      ...(typeof result.result === "string" ? { result: result.result } : {}),
      ...(result.usage && typeof result.usage === "object" && !Array.isArray(result.usage)
        ? { usage: Object.fromEntries(Object.entries(result.usage).filter(([key, value]) => USAGE_FIELDS.has(key) && typeof value === "number" && Number.isFinite(value) && value >= 0)) }
        : {}),
      ...(typeof result.message === "string" ? { message: result.message } : {}),
    }, index + 1);
    results.push(step);

    if (signal?.aborted) {
      return { status: "cancelled", completedSteps: results.length, totalSteps: validatedTasks.length, steps: results, usage: aggregateUsage(results) };
    }

    if (step.status !== "completed") {
      return {
        status: step.status === "approval_required" ? "approval_required" : "halted",
        completedSteps: index,
        totalSteps: validatedTasks.length,
        steps: results,
        usage: aggregateUsage(results),
      };
    }
  }

  return {
    status: "completed",
    completedSteps: results.length,
    totalSteps: validatedTasks.length,
    steps: results,
    usage: aggregateUsage(results),
  };
}
