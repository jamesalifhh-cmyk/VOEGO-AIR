const SPECIALISTS = Object.freeze({
  financial_controller: Object.freeze({
    name: "Controller Financeiro",
    mission: "Organizar controles, conciliações e qualidade dos registros financeiros para apoiar decisões confiáveis.",
    responsibilities: ["conciliação de receitas e despesas", "fechamento e consistência de saldos", "controles internos", "trilha de auditoria", "identificação de divergências"],
    keywords: ["conciliação", "conciliar", "fechamento", "balancete", "contabilidade", "auditoria", "controle interno", "lançamento", "prestação de contas"],
  }),
  revenue_analyst: Object.freeze({
    name: "Analista de Receita",
    mission: "Analisar a formação, recorrência e qualidade da receita sem confundir faturamento, recebimento e lucro.",
    responsibilities: ["receita bruta e líquida", "reembolsos e cancelamentos", "ticket médio e mix de receita", "recebimentos e inadimplência", "reconciliação de vendas"],
    keywords: ["receita", "faturamento", "vendas", "reembolso", "cancelamento", "ticket médio", "upsell", "downsell", "inadimplência", "recebimento"],
  }),
  cost_analyst: Object.freeze({
    name: "Analista de Custos",
    mission: "Mapear custos, despesas e margens com critérios explícitos, rastreáveis e comparáveis.",
    responsibilities: ["custos fixos e variáveis", "despesas por centro de custo", "margem de contribuição", "custo por serviço e unidade", "variações e desvios"],
    keywords: ["custo", "custos", "despesa", "despesas", "margem", "cac", "custo de aquisição", "centro de custo", "custo variável", "custo fixo", "unit economics"],
  }),
  financial_planning: Object.freeze({
    name: "Planejamento Financeiro (FP&A)",
    mission: "Construir orçamentos, projeções e cenários financeiros com premissas verificáveis.",
    responsibilities: ["orçamento e budget", "projeções e forecast", "cenários base, otimista e conservador", "análise de variações", "metas e indicadores financeiros"],
    keywords: ["orçamento", "budget", "planejamento financeiro", "projeção", "projeções", "forecast", "cenário", "cenários", "meta financeira", "planejar"],
  }),
  cash_flow_planner: Object.freeze({
    name: "Planejador de Fluxo de Caixa",
    mission: "Projetar entradas, saídas e necessidades de liquidez sem assumir disponibilidade não comprovada.",
    responsibilities: ["fluxo de caixa", "contas a pagar e receber", "capital de giro", "calendário de vencimentos", "cenários de liquidez"],
    keywords: ["fluxo de caixa", "caixa", "liquidez", "capital de giro", "contas a pagar", "contas a receber", "vencimento", "saldo disponível", "tesouraria"],
  }),
  financial_risk_analyst: Object.freeze({
    name: "Analista de Risco Financeiro",
    mission: "Identificar exposições, concentrações e fragilidades financeiras, separando fatos de hipóteses.",
    responsibilities: ["concentração de receita e custos", "exposição cambial e de contraparte", "sensibilidade de cenários", "riscos de liquidez e crédito", "controles e mitigação"],
    keywords: ["risco financeiro", "exposição", "concentração", "cambial", "contraparte", "sensibilidade", "crédito", "risco de liquidez", "contingência"],
  }),
});

const SPECIALIST_IDS = Object.freeze(Object.keys(SPECIALISTS));
const MAX_TASK_LENGTH = 5000;

function normalizeTask(task) {
  if (typeof task !== "string" || !task.trim()) throw new TypeError("A non-empty Finance task is required.");
  if (task.length > MAX_TASK_LENGTH) throw new RangeError("Finance tasks are limited to 5000 characters.");
  return task.trim().toLocaleLowerCase("pt-BR");
}

export function listFinanceSpecialists() {
  return SPECIALIST_IDS.map((id) => ({
    id,
    name: SPECIALISTS[id].name,
    mission: SPECIALISTS[id].mission,
    responsibilities: [...SPECIALISTS[id].responsibilities],
  }));
}

export function resolveFinanceSpecialist(task, requestedSpecialist) {
  const normalized = normalizeTask(task);
  if (requestedSpecialist !== undefined) {
    if (!SPECIALIST_IDS.includes(requestedSpecialist)) throw new RangeError("Unknown Finance specialist.");
    return { id: requestedSpecialist, confidence: "explicit", name: SPECIALISTS[requestedSpecialist].name };
  }

  const ranked = SPECIALIST_IDS.map((id) => ({
    id,
    score: SPECIALISTS[id].keywords.reduce((score, keyword) => score + (normalized.includes(keyword) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  if (ranked[0].score === 0 || ranked[0].score === ranked[1]?.score) {
    return { id: "financial_controller", confidence: "fallback", name: SPECIALISTS.financial_controller.name };
  }
  const selected = ranked[0].id;
  return { id: selected, confidence: "keyword", name: SPECIALISTS[selected].name };
}

export function getFinanceSpecialistInstruction(specialistId) {
  if (!SPECIALIST_IDS.includes(specialistId)) throw new RangeError("Unknown Finance specialist.");
  const specialist = SPECIALISTS[specialistId];
  return [
    `Especialista de Finanças: ${specialist.name}.`,
    specialist.mission,
    `Responsabilidades: ${specialist.responsibilities.join("; ")}.`,
    "Separe valores realizados, valores previstos e hipóteses; identifique fonte, período, moeda, regime e premissas sempre que disponíveis.",
    "Não invente saldos, lançamentos, contratos, recebimentos, despesas, taxas, impostos ou dados bancários. Preserve valores ausentes como desconhecidos.",
    "Não some moedas, contas, períodos ou bases de reconhecimento incompatíveis. Não confunda faturamento, caixa, receita líquida, margem de contribuição e lucro.",
    "Não execute pagamentos, transferências, cobranças, empréstimos, investimentos, declarações fiscais, alterações bancárias ou lançamentos contábeis.",
    "Não solicite nem exponha senhas, tokens, números completos de cartão, dados bancários de autenticação ou credenciais.",
    "Destaque divergências, riscos, limites dos dados e aprovações humanas necessárias antes de qualquer ação operacional.",
    "Entregue análise objetiva em português brasileiro, com cálculos reproduzíveis, premissas e próximos controles de validação.",
  ].join("\n");
}
