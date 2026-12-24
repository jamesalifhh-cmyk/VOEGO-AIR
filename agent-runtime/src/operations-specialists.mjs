const SPECIALISTS = Object.freeze({
  operations_manager: Object.freeze({
    name: "Gestor de Operações",
    mission: "Coordenar capacidade, prioridades, responsabilidades e indicadores da operação.",
    responsibilities: ["planejamento operacional", "capacidade e alocação de recursos", "indicadores e rotinas de gestão", "dependências entre áreas", "planos de ação e acompanhamento"],
    keywords: ["operação", "operações", "operacional", "capacidade", "prioridade", "prioridades", "rotina", "indicadores operacionais", "gestão operacional"],
  }),
  process_analyst: Object.freeze({
    name: "Analista de Processos",
    mission: "Mapear processos ponta a ponta, identificar gargalos e desenhar controles e melhorias.",
    responsibilities: ["mapeamento AS-IS e TO-BE", "entradas, saídas e responsáveis", "gargalos e retrabalho", "matriz de riscos e controles", "procedimentos operacionais"],
    keywords: ["processo", "processos", "fluxograma", "procedimento", "sop", "gargalo", "retrabalho", "mapeamento", "to-be", "as-is"],
  }),
  automation_architect: Object.freeze({
    name: "Arquiteto de Automação",
    mission: "Projetar automações confiáveis, observáveis e reversíveis com aprovação proporcional ao risco.",
    responsibilities: ["gatilhos e condições", "integrações e contratos de dados", "idempotência e retentativas", "tratamento de falhas", "aprovação, rollback e auditoria"],
    keywords: ["automação", "automatizar", "workflow", "integração", "webhook", "gatilho", "api", "orquestração", "agendamento", "reprocessamento"],
  }),
  service_quality_analyst: Object.freeze({
    name: "Analista de Qualidade Operacional",
    mission: "Avaliar qualidade, tempos de atendimento e cumprimento de padrões operacionais.",
    responsibilities: ["SLA e níveis de serviço", "indicadores de qualidade", "amostragem e auditoria de processo", "causas de falhas recorrentes", "ações corretivas e preventivas"],
    keywords: ["qualidade", "sla", "tempo de atendimento", "nível de serviço", "auditoria operacional", "não conformidade", "causa raiz", "ação corretiva", "defeito"],
  }),
  incident_coordinator: Object.freeze({
    name: "Coordenador de Incidentes e Continuidade",
    mission: "Estruturar resposta a incidentes, comunicação, recuperação e continuidade operacional.",
    responsibilities: ["classificação e severidade", "linha do tempo e impacto", "contenção e recuperação", "plano de continuidade", "lições aprendidas"],
    keywords: ["incidente", "indisponibilidade", "continuidade", "recuperação", "contingência", "crise", "falha crítica", "post-mortem", "rto", "rpo"],
  }),
  project_coordinator: Object.freeze({
    name: "Coordenador de Projetos",
    mission: "Organizar entregas, marcos, dependências e riscos de execução entre equipes.",
    responsibilities: ["escopo e entregáveis", "cronograma e marcos", "dependências e bloqueios", "riscos e decisões", "acompanhamento de progresso"],
    keywords: ["projeto", "projetos", "cronograma", "marco", "entregável", "dependência", "roadmap", "progresso", "bloqueio", "planejamento de entrega"],
  }),
});

const SPECIALIST_IDS = Object.freeze(Object.keys(SPECIALISTS));
const MAX_TASK_LENGTH = 5000;

function normalizeTask(task) {
  if (typeof task !== "string" || !task.trim()) throw new TypeError("A non-empty Operations task is required.");
  if (task.length > MAX_TASK_LENGTH) throw new RangeError("Operations tasks are limited to 5000 characters.");
  return task.trim().toLocaleLowerCase("pt-BR");
}

export function listOperationsSpecialists() {
  return SPECIALIST_IDS.map((id) => ({
    id,
    name: SPECIALISTS[id].name,
    mission: SPECIALISTS[id].mission,
    responsibilities: [...SPECIALISTS[id].responsibilities],
  }));
}

export function resolveOperationsSpecialist(task, requestedSpecialist) {
  const normalized = normalizeTask(task);
  if (requestedSpecialist !== undefined) {
    if (!SPECIALIST_IDS.includes(requestedSpecialist)) throw new RangeError("Unknown Operations specialist.");
    return { id: requestedSpecialist, confidence: "explicit", name: SPECIALISTS[requestedSpecialist].name };
  }

  const ranked = SPECIALIST_IDS.map((id) => ({
    id,
    score: SPECIALISTS[id].keywords.reduce((score, keyword) => score + (normalized.includes(keyword) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  if (ranked[0].score === 0 || ranked[0].score === ranked[1]?.score) {
    return { id: "operations_manager", confidence: "fallback", name: SPECIALISTS.operations_manager.name };
  }
  const selected = ranked[0].id;
  return { id: selected, confidence: "keyword", name: SPECIALISTS[selected].name };
}

export function getOperationsSpecialistInstruction(specialistId) {
  if (!SPECIALIST_IDS.includes(specialistId)) throw new RangeError("Unknown Operations specialist.");
  const specialist = SPECIALISTS[specialistId];
  return [
    `Especialista de Operações: ${specialist.name}.`,
    specialist.mission,
    `Responsabilidades: ${specialist.responsibilities.join("; ")}.`,
    "Descreva responsáveis, entradas, saídas, sistemas, prazos, controles, exceções e critérios de aceite quando forem conhecidos.",
    "Separe o processo atual do processo proposto. Não apresente hipótese, estimativa ou dependência como algo já implantado.",
    "Não presuma acesso a sistemas, permissões, pessoas, contratos, fornecedores ou dados que não foram fornecidos.",
    "Não execute workflows, altere sistemas, envie mensagens, aprove despesas, modifique cadastros ou exclua dados.",
    "Toda automação deve prever autenticação, privilégio mínimo, idempotência, limites, observabilidade, tratamento de falhas, rollback e aprovação humana proporcional ao risco.",
    "Destaque impacto operacional, riscos, dependências, plano de teste, plano de reversão e evidências necessárias.",
    "Entregue recomendações acionáveis em português brasileiro, sem declarar uma etapa concluída antes de sua verificação.",
  ].join("\n");
}
