const SPECIALISTS = Object.freeze({
  traffic_manager: Object.freeze({
    name: "Gestor de Tráfego",
    mission: "Planejar, diagnosticar e acompanhar campanhas pagas com foco em aquisição eficiente.",
    responsibilities: ["estrutura de campanhas", "orçamento e pacing", "CTR, CPC, CPM, CPA e ROAS", "diagnóstico de entrega e conversão", "recomendações de pausa ou escala"],
    keywords: ["meta ads", "google ads", "campanha", "tráfego pago", "ctr", "cpc", "cpm", "cpa", "roas", "orçamento de anúncio", "conjunto de anúncios"],
  }),
  market_intelligence: Object.freeze({
    name: "Espião de Mercado",
    mission: "Produzir inteligência competitiva baseada em fontes públicas, evidências e datas.",
    responsibilities: ["concorrentes e ofertas", "biblioteca de anúncios", "formatos e argumentos", "tendências", "dossiês com fontes"],
    keywords: ["concorrente", "biblioteca de anúncios", "ad library", "mercado", "benchmark", "oferta", "tendência", "inteligência competitiva"],
  }),
  copywriter: Object.freeze({
    name: "Copywriter",
    mission: "Criar comunicação original, clara e adequada ao público, produto e evidências disponíveis.",
    responsibilities: ["ângulos de venda", "headlines e ganchos", "roteiros", "CTAs", "variações e testes de mensagem"],
    keywords: ["copy", "copywriting", "headline", "gancho", "roteiro", "texto de anúncio", "cta", "chamada para ação", "ângulo de venda"],
  }),
  creative_producer: Object.freeze({
    name: "Produtor de Criativos",
    mission: "Especificar e organizar ativos visuais e audiovisuais originais, rastreáveis e adequados aos canais.",
    responsibilities: ["briefings de imagem e vídeo", "animação 2D/3D e voxel", "narração", "formatos e variações", "controle de direitos e versões"],
    keywords: ["criativo", "imagem", "vídeo", "animação", "voxel", "3d", "2d", "narração", "visual", "produção audiovisual"],
  }),
  performance_analyst: Object.freeze({
    name: "Analista de Performance",
    mission: "Interpretar dados de mídia e vendas sem confundir métricas atribuídas, receita e lucro.",
    responsibilities: ["análise de funil", "comparação de campanhas", "receita bruta e líquida", "upsells, downsells e reembolsos", "qualidade e suficiência dos dados"],
    keywords: ["performance", "resultado", "conversão", "funil", "faturamento", "receita", "reembolso", "upsell", "downsell", "margem", "análise de dados"],
  }),
  optimizer: Object.freeze({
    name: "Otimizador",
    mission: "Propor testes e escalas graduais com base em evidências, estabilidade e limites aprovados.",
    responsibilities: ["escala vertical", "escala horizontal", "novos testes", "variações de vencedores", "monitoramento e critérios de parada"],
    keywords: ["otimizar", "otimização", "escala", "escalar", "aumentar orçamento", "teste a/b", "teste", "vencedor", "melhoria contínua"],
  }),
});

const SPECIALIST_IDS = Object.freeze(Object.keys(SPECIALISTS));
const MAX_TASK_LENGTH = 5000;

function normalizeTask(task) {
  if (typeof task !== "string" || !task.trim()) throw new TypeError("A non-empty marketing task is required.");
  if (task.length > MAX_TASK_LENGTH) throw new RangeError("Marketing tasks are limited to 5000 characters.");
  return task.trim().toLocaleLowerCase("pt-BR");
}

export function listMarketingSpecialists() {
  return SPECIALIST_IDS.map((id) => ({
    id,
    name: SPECIALISTS[id].name,
    mission: SPECIALISTS[id].mission,
    responsibilities: [...SPECIALISTS[id].responsibilities],
  }));
}

export function resolveMarketingSpecialist(task, requestedSpecialist) {
  const normalized = normalizeTask(task);
  if (requestedSpecialist !== undefined) {
    if (!SPECIALIST_IDS.includes(requestedSpecialist)) throw new RangeError("Unknown Marketing specialist.");
    return { id: requestedSpecialist, confidence: "explicit", name: SPECIALISTS[requestedSpecialist].name };
  }

  const ranked = SPECIALIST_IDS.map((id) => ({
    id,
    score: SPECIALISTS[id].keywords.reduce((score, keyword) => score + (normalized.includes(keyword) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  if (ranked[0].score === 0 || ranked[0].score === ranked[1]?.score) {
    return { id: "performance_analyst", confidence: "fallback", name: SPECIALISTS.performance_analyst.name };
  }
  const selected = ranked[0].id;
  return { id: selected, confidence: "keyword", name: SPECIALISTS[selected].name };
}

export function getMarketingSpecialistInstruction(specialistId) {
  if (!SPECIALIST_IDS.includes(specialistId)) throw new RangeError("Unknown Marketing specialist.");
  const specialist = SPECIALISTS[specialistId];
  return [
    `Especialista de Marketing: ${specialist.name}.`,
    specialist.mission,
    `Responsabilidades: ${specialist.responsibilities.join("; ")}.`,
    "Use apenas dados e fontes disponíveis. Diferencie fatos, hipóteses e recomendações; informe lacunas e período analisado.",
    "Não copie anúncios, marcas, roteiros ou ativos de terceiros. Crie propostas originais e respeite direitos de uso.",
    "Não publique, pause, ative, duplique campanhas nem altere orçamento. Qualquer ação que possa gerar gasto exige autorização humana explícita e uma integração validada.",
    "Não prometa faturamento, conversões ou ROAS. Não declare vencedor sem amostra e janela de análise adequadas.",
    "Entregue recomendações acionáveis, premissas, riscos e critérios de validação em português brasileiro.",
  ].join("\n");
}

function readNonNegativeNumber(source, key) {
  const value = source[key] ?? 0;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${key} must be a finite non-negative number.`);
  }
  return value;
}

function ratio(numerator, denominator, multiplier = 1) {
  return denominator > 0 ? (numerator / denominator) * multiplier : null;
}

export function calculateMarketingMetrics(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Metrics input must be an object.");
  const allowed = new Set([
    "spend", "impressions", "clicks", "conversions", "grossRevenue",
    "upsellRevenue", "downsellRevenue", "refunds", "variableCosts",
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key))) throw new TypeError("Unsupported marketing metric field.");
  const spend = readNonNegativeNumber(input, "spend");
  const impressions = readNonNegativeNumber(input, "impressions");
  const clicks = readNonNegativeNumber(input, "clicks");
  const conversions = readNonNegativeNumber(input, "conversions");
  const grossRevenue = readNonNegativeNumber(input, "grossRevenue");
  const upsellRevenue = readNonNegativeNumber(input, "upsellRevenue");
  const downsellRevenue = readNonNegativeNumber(input, "downsellRevenue");
  const refunds = readNonNegativeNumber(input, "refunds");
  const variableCosts = readNonNegativeNumber(input, "variableCosts");
  const totalGrossRevenue = grossRevenue + upsellRevenue + downsellRevenue;
  const netRevenue = totalGrossRevenue - refunds;
  return Object.freeze({
    spend,
    impressions,
    clicks,
    conversions,
    ctrPercent: ratio(clicks, impressions, 100),
    cpc: ratio(spend, clicks),
    cpm: ratio(spend, impressions, 1000),
    cpa: ratio(spend, conversions),
    roas: ratio(totalGrossRevenue, spend),
    grossRevenue: totalGrossRevenue,
    refunds,
    netRevenue,
    variableCosts,
    contributionAfterAds: netRevenue - variableCosts - spend,
    dataQuality: refunds > totalGrossRevenue ? "review_required" : "calculated",
    currency: "operator_defined",
    note: "Cálculo sobre os valores informados; confirme moeda, atribuição, janela e origem antes de decidir.",
  });
}

export function createCreativeTestPlan({ targetCount = 36, availableResources = true } = {}) {
  if (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > 40) {
    throw new RangeError("targetCount must be an integer between 1 and 40.");
  }
  if (typeof availableResources !== "boolean") throw new TypeError("availableResources must be a boolean.");
  return Object.freeze({
    status: availableResources ? "draft_plan" : "resource_check_required",
    targetCount: availableResources ? targetCount : 0,
    suggestedInitialRange: Object.freeze({ minimum: 30, maximum: 40 }),
    productionAuthorized: false,
    publicationAuthorized: false,
    note: availableResources
      ? "Volume é uma referência de planejamento, não uma obrigação. Validar orçamento, capacidade, direitos e diversidade antes de produzir."
      : "Não há confirmação de recursos; nenhum volume de produção foi assumido.",
  });
}


const CAMPAIGN_STAGES = Object.freeze([
  Object.freeze({ specialist: "market_intelligence", phase: "research", deliverable: "Dossiê de mercado, concorrentes, ofertas e evidências datadas." }),
  Object.freeze({ specialist: "copywriter", phase: "message_design", deliverable: "Ângulos originais, headlines, ganchos, roteiros e CTAs." }),
  Object.freeze({ specialist: "creative_producer", phase: "creative_brief", deliverable: "Briefings de ativos por canal, formato, proporção e direitos de uso." }),
  Object.freeze({ specialist: "traffic_manager", phase: "campaign_design", deliverable: "Estrutura de campanha, hipótese de público, orçamento proposto e eventos de conversão." }),
  Object.freeze({ specialist: "performance_analyst", phase: "measurement", deliverable: "Plano de mensuração, funil, atribuição, receita e indicadores de qualidade." }),
  Object.freeze({ specialist: "optimizer", phase: "optimization", deliverable: "Critérios de teste, decisão, pausa e escala, sujeitos à aprovação humana." }),
]);

export function createMarketingCampaignBlueprint({
  objective,
  offer,
  targetAudience,
  budgetCap,
  currency,
  conversionEvent = "purchase",
} = {}) {
  const requiredText = (value, key) => {
    if (typeof value !== "string" || !value.trim() || value.length > 1000) {
      throw new TypeError(`${key} must contain 1–1000 characters.`);
    }
    return value.trim();
  };
  const normalizedObjective = requiredText(objective, "objective");
  const normalizedOffer = requiredText(offer, "offer");
  const normalizedAudience = requiredText(targetAudience, "targetAudience");
  if (budgetCap !== undefined && (typeof budgetCap !== "number" || !Number.isFinite(budgetCap) || budgetCap < 0)) {
    throw new TypeError("budgetCap must be a finite non-negative number.");
  }
  if (budgetCap !== undefined && (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency))) {
    throw new TypeError("A three-letter ISO currency is required when budgetCap is supplied.");
  }
  if (typeof conversionEvent !== "string" || !/^[a-z][a-z0-9_]{1,39}$/.test(conversionEvent)) {
    throw new TypeError("conversionEvent must be a safe lowercase identifier.");
  }
  return Object.freeze({
    status: "blueprint_only",
    objective: normalizedObjective,
    offer: normalizedOffer,
    targetAudience: normalizedAudience,
    ...(budgetCap === undefined ? {} : { budgetCap, currency }),
    conversionEvent,
    stages: Object.freeze(CAMPAIGN_STAGES.map((stage, index) => Object.freeze({
      order: index + 1,
      specialist: stage.specialist,
      specialistName: SPECIALISTS[stage.specialist].name,
      phase: stage.phase,
      deliverable: stage.deliverable,
      requiresPreviousStage: index > 0,
    }))),
    approvals: Object.freeze({
      creativeProduction: true,
      campaignPublication: true,
      campaignActivation: true,
      budgetChanges: true,
    }),
    executionAuthorized: false,
    spendAuthorized: false,
    note: "Blueprint de planejamento. Não cria ativos, campanhas, chamadas externas ou gastos; cada fase requer dados e aprovação compatíveis.",
  });
}
