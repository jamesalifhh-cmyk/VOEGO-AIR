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
    ...(specialistId === "creative_producer" ? ["Quando o usuário pedir produção em volume, organize de 30 a 40 briefings distintos por ângulo, formato, hipótese, gancho, prova necessária e CTA. Se faltar evidência, marque como pendente. Briefing não é arquivo de imagem/vídeo; não alegue que o ativo foi produzido."] : []),
    ...(specialistId === "copywriter" ? ["Crie variações originais de headline, gancho e CTA; sinalize alegações que dependem de comprovação e não invente depoimentos, descontos ou escassez."] : []),
    ...(specialistId === "optimizer" ? ["Só recomende escala quando janela, paginação, amostra, CPA-alvo e ROAS-alvo estiverem explicitamente configurados e os dados passarem nos limites. Se faltar qualquer condição, classifique como dados insuficientes ou revisão humana. Nunca pause, ative ou altere orçamento automaticamente."] : []),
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


const CREATIVE_ANGLES = Object.freeze([
  Object.freeze({
    id: "value_clarity",
    label: "Clareza de valor",
    hypothesis: "Uma proposta explicada com clareza pode reduzir dúvidas iniciais.",
    hook: "Entenda como [benefício verificável da oferta] pode ajudar no planejamento da sua viagem.",
    evidence: "Validar o benefício com a descrição real do serviço; não prometer economia, disponibilidade ou resultado.",
  }),
  Object.freeze({
    id: "planning_friction",
    label: "Fricção de planejamento",
    hypothesis: "Abordar uma dificuldade real do público pode aumentar relevância.",
    hook: "Na hora de planejar uma viagem, comece por [dúvida real identificada no público].",
    evidence: "A dúvida deve vir de pesquisa, atendimento ou dados observáveis; não presumir uma dor universal.",
  }),
  Object.freeze({
    id: "discovery",
    label: "Descoberta e inspiração",
    hypothesis: "Uma experiência ou destino relevante pode despertar intenção de pesquisa.",
    hook: "Já pensou em conhecer [destino ou experiência verificada]?",
    evidence: "Usar destinos, imagens e informações atuais, com direitos de uso confirmados.",
  }),
  Object.freeze({
    id: "decision_support",
    label: "Apoio à decisão",
    hypothesis: "Critérios transparentes podem ajudar o público a comparar opções.",
    hook: "Compare [critérios verificáveis] antes de escolher sua próxima viagem.",
    evidence: "Critérios objetivos, atuais e comparáveis; não inventar preços, avaliações ou vantagens.",
  }),
  Object.freeze({
    id: "process_transparency",
    label: "Transparência do processo",
    hypothesis: "Mostrar etapas reais pode reduzir incerteza antes do contato ou da compra.",
    hook: "Veja como funciona [etapa real do serviço VOEGO AIR].",
    evidence: "Confirmar o processo atual com a operação; não prometer prazos ou garantias não documentados.",
  }),
  Object.freeze({
    id: "seasonal_planning",
    label: "Planejamento sazonal",
    hypothesis: "Uma data ou período confirmado pode tornar a mensagem mais contextual.",
    hook: "Comece a planejar sua viagem para [período confirmado].",
    evidence: "Validar datas, disponibilidade e condições; não usar falsa urgência, escassez ou contagem regressiva.",
  }),
  Object.freeze({
    id: "objection_handling",
    label: "Esclarecimento de objeções",
    hypothesis: "Responder uma objeção recorrente com informação verificável pode reduzir incerteza.",
    hook: "Antes de decidir, esclareça [dúvida real sobre o serviço].",
    evidence: "A resposta deve ser confirmada pela operação e não pode criar garantias, políticas ou condições inexistentes.",
  }),
]);

const CREATIVE_FORMATS = Object.freeze([
  Object.freeze({ id: "meta_feed_static", channel: "Meta", format: "Imagem estática de feed", aspectRatio: "1:1", execution: "Uma ideia central, título legível, imagem licenciada e CTA curto." }),
  Object.freeze({ id: "meta_story", channel: "Meta", format: "Story vertical", aspectRatio: "9:16", execution: "Mensagem principal na área segura, sequência visual curta e CTA visível." }),
  Object.freeze({ id: "meta_reel", channel: "Meta", format: "Reel vertical", aspectRatio: "9:16", execution: "Abertura visual imediata, roteiro objetivo, legendas e encerramento com CTA." }),
  Object.freeze({ id: "meta_carousel", channel: "Meta", format: "Carrossel", aspectRatio: "4:5", execution: "Uma ideia por cartão, progressão lógica e último cartão com CTA." }),
  Object.freeze({ id: "google_search", channel: "Google", format: "Anúncio responsivo de pesquisa", aspectRatio: "texto", execution: "Títulos e descrições independentes, sem alegações não comprovadas." }),
  Object.freeze({ id: "google_display", channel: "Google", format: "Display responsivo", aspectRatio: "1.91:1 e 1:1", execution: "Imagem de marca autorizada, mensagem curta e hierarquia visual simples." }),
]);

export function createCreativeBriefBatch({
  objective,
  offer,
  targetAudience,
  targetCount = 36,
} = {}) {
  const requiredText = (value, key) => {
    if (typeof value !== "string" || !value.trim() || value.length > 1000) {
      throw new TypeError(key + " must contain 1–1000 characters.");
    }
    return value.trim();
  };
  const normalizedObjective = requiredText(objective, "objective");
  const normalizedOffer = requiredText(offer, "offer");
  const normalizedAudience = requiredText(targetAudience, "targetAudience");
  if (!Number.isInteger(targetCount) || targetCount < 30 || targetCount > 40) {
    throw new RangeError("targetCount must be an integer between 30 and 40.");
  }
  const briefs = [];
  for (let index = 0; index < targetCount; index += 1) {
    const angle = CREATIVE_ANGLES[Math.floor(index / CREATIVE_FORMATS.length) % CREATIVE_ANGLES.length];
    const format = CREATIVE_FORMATS[index % CREATIVE_FORMATS.length];
    briefs.push(Object.freeze({
      id: "VOEGO-CRE-" + String(index + 1).padStart(2, "0"),
      angleId: angle.id,
      angle: angle.label,
      channel: format.channel,
      format: format.format,
      aspectRatio: format.aspectRatio,
      objective: normalizedObjective,
      offer: normalizedOffer,
      targetAudience: normalizedAudience,
      hypothesis: angle.hypothesis,
      hookTemplate: angle.hook,
      execution: format.execution,
      proofRequirement: angle.evidence,
      testVariable: "Ângulo da mensagem e formato criativo",
      controlVariable: "Oferta, público, evento de conversão e janela de mensuração",
      callToAction: "Conheça a VOEGO AIR",
      status: "brief_ready_for_human_review",
      assetCreated: false,
      publicationAuthorized: false,
    }));
  }
  return Object.freeze({
    status: "brief_batch_ready_for_review",
    brand: "VOEGO AIR",
    targetCount,
    uniqueAngles: new Set(briefs.map((brief) => brief.angleId)).size,
    formats: CREATIVE_FORMATS.length,
    briefs: Object.freeze(briefs),
    productionAuthorized: false,
    publicationAuthorized: false,
    safeguards: Object.freeze([
      "Não inventar depoimentos, avaliações, preços, descontos, disponibilidade ou resultados.",
      "Confirmar direitos de imagem, música, marcas e materiais de terceiros.",
      "Validar oferta, datas, destino e processo operacional antes da produção.",
      "Tratar cada briefing como hipótese de teste, não como previsão de performance.",
    ]),
  });
}
