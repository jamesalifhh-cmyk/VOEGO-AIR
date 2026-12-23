export const DEPARTMENTS = Object.freeze([
  "engineering", "finance", "marketing", "customer_support",
  "travel", "legal", "operations", "research",
]);

const KEYWORDS = new Map([
  ["engineering", ["código", "bug", "site", "sistema", "software", "programação", "deploy", "api", "interface"]],
  ["finance", ["financeiro", "finanças", "receita", "despesa", "custo", "orçamento", "lucro", "fluxo de caixa"]],
  ["marketing", ["marketing", "campanha", "anúncio", "publicação", "rede social", "conteúdo", "marca"]],
  ["customer_support", ["cliente", "atendimento", "suporte", "reclamação", "solicitação", "responder cliente"]],
  ["travel", ["viagem", "destino", "hotel", "passagem", "voo", "roteiro", "turismo"]],
  ["legal", ["jurídico", "contrato", "termo", "privacidade", "lei", "obrigação", "regulamento"]],
  ["operations", ["operação", "processo", "automação", "workflow", "rotina", "procedimento"]],
  ["research", ["pesquisa", "concorrente", "mercado", "benchmark", "tendência", "estudo"]],
]);

export function routeDepartment(task, requestedDepartment) {
  if (typeof task !== "string" || task.trim() === "") throw new TypeError("A non-empty task description is required.");
  if (requestedDepartment !== undefined) {
    if (!DEPARTMENTS.includes(requestedDepartment)) throw new RangeError("The requested department is not one of the eight official departments.");
    return { department: requestedDepartment, confidence: "explicit" };
  }
  const normalized = task.toLocaleLowerCase("pt-BR");
  const scores = [...KEYWORDS].map(([department, words]) => ({
    department,
    score: words.reduce((total, word) => total + (normalized.includes(word) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  if (scores.length === 0 || scores[0].score === 0 || scores[0].score === scores[1]?.score) {
    return { department: "research", confidence: "fallback" };
  }
  return { department: scores[0].department, confidence: "keyword" };
}
