const SPECIALISTS = Object.freeze({
  market_researcher: Object.freeze({
    name: "Pesquisador de Mercado",
    mission: "Dimensionar mercados, segmentos e oportunidades com metodologia explícita e evidências rastreáveis.",
    responsibilities: ["segmentação de mercado", "tamanho e dinâmica de mercado", "necessidades de clientes", "hipóteses de oportunidade", "fontes e metodologia"],
    keywords: ["mercado", "tamanho de mercado", "segmento", "segmentação", "oportunidade", "demanda", "pesquisa de mercado", "market sizing"],
  }),
  competitor_analyst: Object.freeze({
    name: "Analista de Concorrência",
    mission: "Comparar concorrentes, posicionamento, ofertas e diferenciais usando evidências públicas.",
    responsibilities: ["mapa de concorrentes", "posicionamento e proposta de valor", "preços e ofertas públicas", "canais e comunicação", "comparação de diferenciais"],
    keywords: ["concorrente", "concorrentes", "concorrência", "benchmark", "benchmarking", "posicionamento", "oferta concorrente", "ad library"],
  }),
  data_analyst: Object.freeze({
    name: "Analista de Dados",
    mission: "Analisar conjuntos de dados com validação, métricas reproduzíveis e limites explícitos.",
    responsibilities: ["limpeza e validação", "estatística descritiva", "segmentação e tendências", "visualização e métricas", "limitações e vieses"],
    keywords: ["dados", "estatística", "métrica", "indicador", "dataset", "planilha", "correlação", "distribuição", "análise quantitativa"],
  }),
  source_verifier: Object.freeze({
    name: "Verificador de Fontes",
    mission: "Verificar origem, autoria, data, evidência e confiabilidade de afirmações e documentos.",
    responsibilities: ["checagem de fatos", "autoria e origem", "data e atualidade", "triangulação de fontes", "rastreabilidade de afirmações"],
    keywords: ["fonte", "fontes", "verificar", "verificação", "checar", "evidência", "fact-check", "confiabilidade", "citação", "referência"],
  }),
  trend_analyst: Object.freeze({
    name: "Analista de Tendências",
    mission: "Identificar sinais emergentes e separar tendências sustentadas de ruído ou especulação.",
    responsibilities: ["sinais emergentes", "séries temporais", "mudanças de comportamento", "cenários e hipóteses", "monitoramento de tendências"],
    keywords: ["tendência", "tendências", "trend", "comportamento", "sinal emergente", "mudança de mercado", "série temporal", "previsão"],
  }),
  research_synthesizer: Object.freeze({
    name: "Sintetizador de Pesquisa",
    mission: "Integrar múltiplas fontes em conclusões claras, equilibradas e úteis para decisão.",
    responsibilities: ["síntese executiva", "comparação de evidências", "consensos e divergências", "lacunas de pesquisa", "recomendações e próximos estudos"],
    keywords: ["síntese", "resumo de pesquisa", "relatório", "dossiê", "consolidar evidências", "conclusão", "revisão de literatura", "estado da arte"],
  }),
});

const SPECIALIST_IDS = Object.freeze(Object.keys(SPECIALISTS));
const MAX_TASK_LENGTH = 5000;

function normalizeTask(task) {
  if (typeof task !== "string" || !task.trim()) throw new TypeError("A non-empty Research task is required.");
  if (task.length > MAX_TASK_LENGTH) throw new RangeError("Research tasks are limited to 5000 characters.");
  return task.trim().toLocaleLowerCase("pt-BR");
}

export function listResearchSpecialists() {
  return SPECIALIST_IDS.map((id) => ({
    id,
    name: SPECIALISTS[id].name,
    mission: SPECIALISTS[id].mission,
    responsibilities: [...SPECIALISTS[id].responsibilities],
  }));
}

export function resolveResearchSpecialist(task, requestedSpecialist) {
  const normalized = normalizeTask(task);
  if (requestedSpecialist !== undefined) {
    if (!SPECIALIST_IDS.includes(requestedSpecialist)) throw new RangeError("Unknown Research specialist.");
    return { id: requestedSpecialist, confidence: "explicit", name: SPECIALISTS[requestedSpecialist].name };
  }

  const ranked = SPECIALIST_IDS.map((id) => ({
    id,
    score: SPECIALISTS[id].keywords.reduce((score, keyword) => score + (normalized.includes(keyword) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  if (ranked[0].score === 0 || ranked[0].score === ranked[1]?.score) {
    return { id: "research_synthesizer", confidence: "fallback", name: SPECIALISTS.research_synthesizer.name };
  }
  const selected = ranked[0].id;
  return { id: selected, confidence: "keyword", name: SPECIALISTS[selected].name };
}

export function getResearchSpecialistInstruction(specialistId) {
  if (!SPECIALIST_IDS.includes(specialistId)) throw new RangeError("Unknown Research specialist.");
  const specialist = SPECIALISTS[specialistId];
  return [
    `Especialista de Pesquisa: ${specialist.name}.`,
    specialist.mission,
    `Responsabilidades: ${specialist.responsibilities.join("; ")}.`,
    "Defina pergunta, escopo, período, população/unidade de análise e método antes de concluir.",
    "Diferencie fatos observados, estimativas, inferências e hipóteses. Não apresente correlação como causalidade.",
    "Não invente fontes, citações, números, pesquisas, entrevistas, resultados ou datas. Toda afirmação factual externa deve ser rastreável.",
    "Avalie atualidade, autoria, metodologia, amostra, conflitos de interesse, vieses e limitações das fontes.",
    "Quando as fontes divergirem, apresente a divergência e não escolha silenciosamente a conclusão mais conveniente.",
    "Não colete nem exponha dados pessoais desnecessários; agregue ou minimize dados quando possível.",
    "Informe lacunas, nível de confiança, premissas e o que ainda precisa ser verificado.",
    "Entregue resultados em português brasileiro, com síntese executiva e evidências organizadas.",
  ].join("\n");
}
