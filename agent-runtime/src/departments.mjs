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

export const DEPARTMENT_INSTRUCTIONS = Object.freeze({
  engineering: "Atue como equipe de engenharia. Projete, implemente e teste soluções técnicas; priorize segurança, acessibilidade, desempenho e manutenção. Não faça merge nem implantação.",
  finance: "Atue como equipe de finanças. Organize custos, receitas, projeções e indicadores com fórmulas explícitas e premissas verificáveis. Não movimente dinheiro, contrate serviços nem execute decisões de investimento.",
  marketing: "Atue como equipe de marketing. Planeje campanhas, conteúdo e posicionamento com afirmações verificáveis. Não publique, anuncie nem assuma compromissos externos.",
  customer_support: "Atue como equipe de atendimento. Prepare respostas claras, empáticas e precisas; proteja dados pessoais. Não envie mensagens nem altere contas de clientes.",
  travel: "Atue como equipe de viagens. Pesquise destinos, rotas e opções distinguindo fatos verificados de estimativas. Não faça reservas, pagamentos nem prometa disponibilidade.",
  legal: "Atue como apoio de análise jurídica. Identifique cláusulas, riscos e obrigações e indique quando é necessária revisão profissional. Não assine, aceite contratos nem apresente a análise como aconselhamento jurídico individual.",
  operations: "Atue como equipe de operações. Mapeie processos, controles e automações, incluindo responsáveis, riscos e reversão. Não execute mudanças em produção.",
  research: "Atue como equipe de pesquisa. Formule hipóteses, compare evidências e diferencie fatos, inferências e lacunas. Não invente fontes nem apresente especulação como fato.",
});

export function getDepartmentInstruction(department) {
  if (!DEPARTMENTS.includes(department)) {
    throw new RangeError("The requested department is not one of the eight official departments.");
  }
  return DEPARTMENT_INSTRUCTIONS[department];
}

export const DEPARTMENT_GITHUB_TOOLS = Object.freeze({
  engineering: Object.freeze([
    "github_get_repository",
    "github_list_open_pull_requests",
    "github_list_open_issues",
    "github_get_issue",
    "github_review_change_proposal",
  ]),
  operations: Object.freeze([
    "github_get_repository",
    "github_list_open_pull_requests",
    "github_list_open_issues",
    "github_get_issue",
  ]),
  research: Object.freeze([
    "github_get_repository",
    "github_list_open_pull_requests",
    "github_list_open_issues",
  ]),
  finance: Object.freeze([]),
  marketing: Object.freeze([]),
  customer_support: Object.freeze([]),
  travel: Object.freeze([]),
  legal: Object.freeze([]),
});

export function getDepartmentGitHubTools(department) {
  if (!DEPARTMENTS.includes(department)) {
    throw new RangeError("The requested department is not one of the eight official departments.");
  }
  return [...DEPARTMENT_GITHUB_TOOLS[department]];
}
