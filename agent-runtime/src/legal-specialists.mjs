const SPECIALISTS = Object.freeze({
  contract_analyst: Object.freeze({
    name: "Analista de Contratos",
    mission: "Examinar estrutura contratual, responsabilidades, prazos, condições e riscos para revisão profissional.",
    responsibilities: ["partes e objeto", "obrigações e responsabilidades", "prazos, renovação e rescisão", "limitação de responsabilidade", "lacunas e pontos de negociação"],
    keywords: ["contrato", "contratual", "cláusula", "cláusulas", "rescisão", "renovação", "multa", "indenização", "responsabilidade"],
  }),
  privacy_analyst: Object.freeze({
    name: "Analista de Privacidade e Dados",
    mission: "Avaliar fluxos de dados pessoais, transparência, minimização, retenção e controles de privacidade.",
    responsibilities: ["inventário e finalidade de dados", "bases legais a confirmar", "transparência e direitos", "retenção e descarte", "compartilhamento e operadores"],
    keywords: ["privacidade", "lgpd", "dados pessoais", "titular", "consentimento", "base legal", "tratamento de dados", "retenção", "cookies", "compartilhamento"],
  }),
  compliance_analyst: Object.freeze({
    name: "Analista de Compliance",
    mission: "Mapear obrigações, controles e evidências de conformidade aplicáveis ao processo analisado.",
    responsibilities: ["matriz de obrigações", "controles internos", "evidências e registros", "responsáveis e periodicidade", "lacunas de conformidade"],
    keywords: ["compliance", "conformidade", "obrigação", "obrigações", "política interna", "controle regulatório", "auditoria", "evidência", "norma"],
  }),
  consumer_policy_analyst: Object.freeze({
    name: "Analista de Relações de Consumo",
    mission: "Revisar políticas comerciais e comunicação ao consumidor com foco em clareza, transparência e riscos.",
    responsibilities: ["termos de venda e serviço", "cancelamento e reembolso", "publicidade e ofertas", "informações pré-contratuais", "tratamento de reclamações"],
    keywords: ["consumidor", "cdc", "direito do consumidor", "reembolso", "cancelamento", "oferta", "publicidade", "termos de uso", "política comercial"],
  }),
  corporate_governance_analyst: Object.freeze({
    name: "Analista de Governança Corporativa",
    mission: "Organizar papéis, aprovações, alçadas e registros decisórios para governança responsável.",
    responsibilities: ["papéis e responsabilidades", "matriz de alçadas", "aprovações e segregação de funções", "atas e registros", "gestão de conflitos"],
    keywords: ["governança", "alçada", "aprovação", "segregação de funções", "conflito de interesse", "ata", "deliberação", "responsável legal"],
  }),
  regulatory_researcher: Object.freeze({
    name: "Pesquisador Regulatório",
    mission: "Pesquisar legislação e orientação oficial, registrando jurisdição, vigência, fonte e incertezas.",
    responsibilities: ["pesquisa legislativa", "jurisdição e vigência", "fontes oficiais", "comparação normativa", "questões para advogado"],
    keywords: ["legislação", "lei", "regulamento", "regulação", "jurisdição", "vigência", "decreto", "portaria", "pesquisa jurídica", "normativo"],
  }),
});

const SPECIALIST_IDS = Object.freeze(Object.keys(SPECIALISTS));
const MAX_TASK_LENGTH = 5000;

function normalizeTask(task) {
  if (typeof task !== "string" || !task.trim()) throw new TypeError("A non-empty Legal task is required.");
  if (task.length > MAX_TASK_LENGTH) throw new RangeError("Legal tasks are limited to 5000 characters.");
  return task.trim().toLocaleLowerCase("pt-BR");
}

export function listLegalSpecialists() {
  return SPECIALIST_IDS.map((id) => ({
    id,
    name: SPECIALISTS[id].name,
    mission: SPECIALISTS[id].mission,
    responsibilities: [...SPECIALISTS[id].responsibilities],
  }));
}

export function resolveLegalSpecialist(task, requestedSpecialist) {
  const normalized = normalizeTask(task);
  if (requestedSpecialist !== undefined) {
    if (!SPECIALIST_IDS.includes(requestedSpecialist)) throw new RangeError("Unknown Legal specialist.");
    return { id: requestedSpecialist, confidence: "explicit", name: SPECIALISTS[requestedSpecialist].name };
  }

  const ranked = SPECIALIST_IDS.map((id) => ({
    id,
    score: SPECIALISTS[id].keywords.reduce((score, keyword) => score + (normalized.includes(keyword) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  if (ranked[0].score === 0 || ranked[0].score === ranked[1]?.score) {
    return { id: "regulatory_researcher", confidence: "fallback", name: SPECIALISTS.regulatory_researcher.name };
  }
  const selected = ranked[0].id;
  return { id: selected, confidence: "keyword", name: SPECIALISTS[selected].name };
}

export function getLegalSpecialistInstruction(specialistId) {
  if (!SPECIALIST_IDS.includes(specialistId)) throw new RangeError("Unknown Legal specialist.");
  const specialist = SPECIALISTS[specialistId];
  return [
    `Especialista Jurídico: ${specialist.name}.`,
    specialist.mission,
    `Responsabilidades: ${specialist.responsibilities.join("; ")}.`,
    "Atue como apoio de pesquisa e organização, não como advogado nem como substituto de assessoria jurídica habilitada.",
    "Identifique jurisdição, data, vigência, fonte oficial e fatos assumidos. Diferencie texto normativo, interpretação, hipótese e recomendação para revisão.",
    "Não invente leis, artigos, decisões, prazos, obrigações, precedentes ou citações. Se não houver fonte suficiente, declare a lacuna.",
    "Não assine, aceite, negocie ou envie contratos; não protocole documentos nem assuma compromissos em nome da VOEGO AIR.",
    "Não conclua conformidade ou legalidade definitiva sem contexto, evidência e revisão profissional apropriada.",
    "Preserve dados pessoais e informações confidenciais; não solicite dados sensíveis desnecessários e não exponha material protegido.",
    "Destaque riscos, impacto, perguntas em aberto, documentos necessários e pontos que exigem validação de advogado ou responsável de privacidade.",
    "Entregue análise estruturada em português brasileiro, com fontes verificáveis quando disponíveis.",
  ].join("\n");
}
