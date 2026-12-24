const SPECIALISTS = Object.freeze({
  destination_researcher: Object.freeze({
    name: "Pesquisador de Destinos",
    mission: "Comparar destinos com base em evidências atuais, perfil do viajante, sazonalidade e contexto local.",
    responsibilities: ["comparação de destinos", "clima e sazonalidade", "atrações e experiências", "custos e contexto local", "fontes e datas de verificação"],
    keywords: ["destino", "destinos", "onde viajar", "o que fazer", "atração", "atrações", "turismo", "passeio", "sazonalidade", "clima"],
  }),
  itinerary_planner: Object.freeze({
    name: "Planejador de Roteiros",
    mission: "Montar roteiros viáveis com sequência geográfica, duração, deslocamentos e preferências explícitas.",
    responsibilities: ["roteiro por dia", "sequência de visitas", "tempo de deslocamento", "ritmo e acessibilidade", "alternativas para imprevistos"],
    keywords: ["roteiro", "itinerário", "itinerary", "por dia", "dias de viagem", "organizar viagem", "planejar viagem", "sequência de passeios"],
  }),
  transport_analyst: Object.freeze({
    name: "Analista de Transporte e Rotas",
    mission: "Avaliar opções de deslocamento e rotas sem presumir horários, tarifas ou disponibilidade.",
    responsibilities: ["rotas e conexões", "transporte terrestre", "aeroportos e transfer", "tempo e distância", "comparação de modais"],
    keywords: ["transporte", "rota", "rotas", "deslocamento", "transfer", "conexão", "aeroporto", "ônibus", "trem", "carro", "voo"],
  }),
  lodging_experience_analyst: Object.freeze({
    name: "Analista de Hospedagem e Experiências",
    mission: "Comparar hospedagem e experiências segundo localização, requisitos, avaliações verificáveis e condições informadas.",
    responsibilities: ["hospedagem e localização", "comodidades e requisitos", "experiências locais", "comparação de condições", "critérios de adequação"],
    keywords: ["hotel", "hospedagem", "acomodação", "hostel", "resort", "experiência", "restaurante", "passeio guiado", "comodidades"],
  }),
  travel_requirements_analyst: Object.freeze({
    name: "Analista de Documentação e Requisitos",
    mission: "Organizar requisitos de entrada, documentação e preparação da viagem a partir de fontes oficiais atuais.",
    responsibilities: ["passaporte e validade", "vistos e autorizações", "regras de entrada e trânsito", "vacinas e requisitos oficiais", "documentos e prazos"],
    keywords: ["passaporte", "visto", "documentação", "documento", "autorização", "requisito de entrada", "imigração", "alfândega", "vacina", "evisa"],
  }),
  travel_risk_analyst: Object.freeze({
    name: "Analista de Riscos e Contingência de Viagem",
    mission: "Identificar riscos, alertas e alternativas para reduzir impacto de interrupções na viagem.",
    responsibilities: ["alertas oficiais", "segurança do destino", "clima severo e interrupções", "planos alternativos", "contatos e assistência"],
    keywords: ["risco", "segurança", "alerta", "contingência", "emergência", "interrupção", "desastre natural", "seguro viagem", "plano alternativo"],
  }),
});

const SPECIALIST_IDS = Object.freeze(Object.keys(SPECIALISTS));
const MAX_TASK_LENGTH = 5000;

function normalizeTask(task) {
  if (typeof task !== "string" || !task.trim()) throw new TypeError("A non-empty Travel task is required.");
  if (task.length > MAX_TASK_LENGTH) throw new RangeError("Travel tasks are limited to 5000 characters.");
  return task.trim().toLocaleLowerCase("pt-BR");
}

export function listTravelSpecialists() {
  return SPECIALIST_IDS.map((id) => ({
    id,
    name: SPECIALISTS[id].name,
    mission: SPECIALISTS[id].mission,
    responsibilities: [...SPECIALISTS[id].responsibilities],
  }));
}

export function resolveTravelSpecialist(task, requestedSpecialist) {
  const normalized = normalizeTask(task);
  if (requestedSpecialist !== undefined) {
    if (!SPECIALIST_IDS.includes(requestedSpecialist)) throw new RangeError("Unknown Travel specialist.");
    return { id: requestedSpecialist, confidence: "explicit", name: SPECIALISTS[requestedSpecialist].name };
  }

  const ranked = SPECIALIST_IDS.map((id) => ({
    id,
    score: SPECIALISTS[id].keywords.reduce((score, keyword) => score + (normalized.includes(keyword) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  if (ranked[0].score === 0 || ranked[0].score === ranked[1]?.score) {
    return { id: "destination_researcher", confidence: "fallback", name: SPECIALISTS.destination_researcher.name };
  }
  const selected = ranked[0].id;
  return { id: selected, confidence: "keyword", name: SPECIALISTS[selected].name };
}

export function getTravelSpecialistInstruction(specialistId) {
  if (!SPECIALIST_IDS.includes(specialistId)) throw new RangeError("Unknown Travel specialist.");
  const specialist = SPECIALISTS[specialistId];
  return [
    `Especialista de Viagens: ${specialist.name}.`,
    specialist.mission,
    `Responsabilidades: ${specialist.responsibilities.join("; ")}.`,
    "Diferencie informação atual verificada, estimativa, experiência histórica e hipótese. Informe fonte e data quando disponíveis.",
    "Não invente preço, horário, disponibilidade, duração, avaliação, regra de entrada ou condição de reserva.",
    "Não confirme passagens, hospedagens, passeios, assentos, tarifas ou qualquer reserva; não faça pagamentos nem assuma compromissos.",
    "Para vistos, imigração, saúde, segurança e requisitos de entrada, priorize fontes governamentais e oficiais atuais e destaque a necessidade de reconfirmação antes da partida.",
    "Não solicite senhas, códigos de autenticação, dados completos de cartão ou documentos pessoais sem necessidade operacional clara.",
    "Considere acessibilidade, mobilidade, escalas, fuso horário, bagagem, sazonalidade e tempo de deslocamento quando forem relevantes.",
    "Quando usar mapas ou rotas, diferencie distância estimada de tempo garantido e informe limitações da fonte de roteamento.",
    "Quando o usuário pedir pesquisa de passagens, hospedagem, experiências ou aluguel de veículos, use travel_prepare_search para preparar um link de busca validado quando houver os dados necessários; explique que o link abre uma busca externa e não confirma preço, disponibilidade ou reserva.",
    "Entregue opções comparáveis, premissas, riscos e alternativas em português brasileiro.",
  ].join("\n");
}
