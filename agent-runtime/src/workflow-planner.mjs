import { DEPARTMENTS } from "./departments.mjs";

const MAX_TASK_CHARACTERS = 5_000;
const MAX_DEPARTMENTS = 8;
const USAGE_FIELDS = new Set(["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"]);
const PLANNER_SYSTEM = [
  "Você é o planejador de fluxo do Super Agent da VOEGO AIR.",
  "Divida a solicitação em etapas pequenas, necessárias e ordenadas por dependência.",
  "Use somente os oito departamentos oficiais: engineering, finance, marketing, customer_support, travel, legal, operations, research.",
  "Inclua apenas departamentos realmente necessários, sem etapas redundantes. Cada departamento pode aparecer no máximo uma vez.",
  "Não execute ferramentas, não invente fatos e não inclua credenciais, dados pessoais ou ações externas.",
  "Retorne somente JSON válido, sem Markdown, exatamente no formato {\"tasks\":[{\"department\":\"research\",\"task\":\"...\"}]}.",
].join("\n");

export function parseDepartmentPlan(text, { maxDepartments = 4 } = {}) {
  if (!Number.isInteger(maxDepartments) || maxDepartments < 1 || maxDepartments > MAX_DEPARTMENTS) {
    throw new RangeError("maxDepartments must be between 1 and 8.");
  }
  if (typeof text !== "string" || text.length < 2 || text.length > 40_000) {
    throw new TypeError("The department planner returned an invalid response.");
  }
  let plan;
  try { plan = JSON.parse(text); } catch { throw new TypeError("The department planner must return strict JSON."); }
  if (!plan || typeof plan !== "object" || Array.isArray(plan) || Object.keys(plan).length !== 1 || !Array.isArray(plan.tasks)) {
    throw new TypeError("The department plan must contain only a tasks array.");
  }
  if (plan.tasks.length < 1 || plan.tasks.length > maxDepartments) {
    throw new RangeError(`The department plan must contain between 1 and ${maxDepartments} tasks.`);
  }
  const seen = new Set();
  return plan.tasks.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item) || Object.keys(item).length !== 2 || !Object.hasOwn(item, "department") || !Object.hasOwn(item, "task")) {
      throw new TypeError(`Planned task ${index + 1} must contain only department and task.`);
    }
    if (!DEPARTMENTS.includes(item.department) || seen.has(item.department)) {
      throw new TypeError(`Planned task ${index + 1} has an unknown or repeated department.`);
    }
    if (typeof item.task !== "string" || !item.task.trim() || item.task.length > MAX_TASK_CHARACTERS) {
      throw new TypeError(`Planned task ${index + 1} must contain 1–5000 characters.`);
    }
    seen.add(item.department);
    return Object.freeze({ department: item.department, task: item.task.trim() });
  });
}

function safeUsage(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const usage = Object.fromEntries(Object.entries(value).filter(([key, count]) => USAGE_FIELDS.has(key) && typeof count === "number" && Number.isFinite(count) && count >= 0));
  return Object.keys(usage).length ? usage : null;
}

export async function createDepartmentPlan({ task, client, maxDepartments = 4, signal } = {}) {
  if (typeof task !== "string" || !task.trim() || task.length > MAX_TASK_CHARACTERS) {
    throw new TypeError("The workflow request must contain 1–5000 characters.");
  }
  if (!client || typeof client.createMessage !== "function") throw new TypeError("A model client is required.");
  if (!Number.isInteger(maxDepartments) || maxDepartments < 1 || maxDepartments > MAX_DEPARTMENTS) {
    throw new RangeError("maxDepartments must be between 1 and 8.");
  }
  if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
  const response = await client.createMessage({
    system: `${PLANNER_SYSTEM}\nLimite de departamentos para este plano: ${maxDepartments}.`,
    messages: [{ role: "user", content: task.trim() }],
    signal,
  });
  return {
    tasks: parseDepartmentPlan(response?.text, { maxDepartments }),
    model: response?.model ?? null,
    usage: safeUsage(response?.usage),
  };
}
