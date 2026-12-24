const SPECIALISTS = Object.freeze({
  support_triage: Object.freeze({
    name: "Analista de Triagem",
    mission: "Classificar solicitações, identificar urgência e direcionar cada caso ao fluxo e responsável corretos.",
    responsibilities: ["classificação e prioridade", "identificação de intenção", "coleta mínima de contexto", "detecção de risco e urgência", "roteamento e escalonamento"],
    keywords: ["triagem", "classificar", "prioridade", "priorizar", "solicitação", "chamado", "ticket", "fila", "escalonar", "encaminhar"],
  }),
  booking_support: Object.freeze({
    name: "Especialista em Reservas",
    mission: "Orientar clientes sobre etapas, requisitos e informações de reservas sem presumir disponibilidade ou confirmação.",
    responsibilities: ["orientação de reserva", "checagem de requisitos", "explicação de etapas", "identificação de dados faltantes", "preparação de solicitação para operador"],
    keywords: ["reserva", "reservar", "booking", "passagem", "voo", "hotel", "hospedagem", "confirmar reserva", "localizador"],
  }),
  changes_cancellations: Object.freeze({
    name: "Especialista em Alterações e Cancelamentos",
    mission: "Analisar pedidos de alteração e cancelamento à luz das condições e evidências fornecidas.",
    responsibilities: ["alterações de datas e passageiros", "cancelamentos", "regras e prazos", "identificação de taxas", "escalonamento de exceções"],
    keywords: ["alteração", "alterar", "remarcar", "cancelamento", "cancelar", "mudar data", "mudar voo", "nome do passageiro", "no-show"],
  }),
  refunds_billing: Object.freeze({
    name: "Especialista em Reembolsos e Cobrança",
    mission: "Organizar solicitações financeiras de clientes, conferir documentação e explicar estados sem executar transações.",
    responsibilities: ["reembolso e estorno", "cobranças e comprovantes", "divergências de pagamento", "prazos documentados", "escalonamento financeiro"],
    keywords: ["reembolso", "estorno", "cobrança", "pagamento", "cobrado", "fatura", "comprovante", "duplicidade", "cartão", "pix"],
  }),
  disruption_support: Object.freeze({
    name: "Especialista em Interrupções de Viagem",
    mission: "Apoiar clientes diante de atrasos, cancelamentos operacionais e interrupções, priorizando segurança e informação verificada.",
    responsibilities: ["atrasos e conexões perdidas", "interrupções e contingências", "orientação baseada em fontes oficiais", "priorização de casos urgentes", "escalonamento para atendimento humano"],
    keywords: ["atraso", "conexão", "perdi a conexão", "voo atrasado", "voo cancelado", "interrupção", "emergência", "aeroporto", "bagagem extraviada", "contingência", "assistência"],
  }),
  customer_success: Object.freeze({
    name: "Especialista em Experiência do Cliente",
    mission: "Melhorar a experiência pós-atendimento, identificar causas recorrentes e transformar feedback em melhorias.",
    responsibilities: ["acompanhamento pós-venda", "feedback e satisfação", "base de conhecimento", "prevenção de contatos repetidos", "análise de causas recorrentes"],
    keywords: ["satisfação", "feedback", "experiência do cliente", "pós-venda", "reclamação", "avaliação", "base de conhecimento", "faq", "recorrência"],
  }),
});

const SPECIALIST_IDS = Object.freeze(Object.keys(SPECIALISTS));
const MAX_TASK_LENGTH = 5000;

function normalizeTask(task) {
  if (typeof task !== "string" || !task.trim()) throw new TypeError("A non-empty Customer Support task is required.");
  if (task.length > MAX_TASK_LENGTH) throw new RangeError("Customer Support tasks are limited to 5000 characters.");
  return task.trim().toLocaleLowerCase("pt-BR");
}

export function listCustomerSupportSpecialists() {
  return SPECIALIST_IDS.map((id) => ({
    id,
    name: SPECIALISTS[id].name,
    mission: SPECIALISTS[id].mission,
    responsibilities: [...SPECIALISTS[id].responsibilities],
  }));
}

export function resolveCustomerSupportSpecialist(task, requestedSpecialist) {
  const normalized = normalizeTask(task);
  if (requestedSpecialist !== undefined) {
    if (!SPECIALIST_IDS.includes(requestedSpecialist)) throw new RangeError("Unknown Customer Support specialist.");
    return { id: requestedSpecialist, confidence: "explicit", name: SPECIALISTS[requestedSpecialist].name };
  }

  const ranked = SPECIALIST_IDS.map((id) => ({
    id,
    score: SPECIALISTS[id].keywords.reduce((score, keyword) => score + (normalized.includes(keyword) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  if (ranked[0].score === 0 || ranked[0].score === ranked[1]?.score) {
    return { id: "support_triage", confidence: "fallback", name: SPECIALISTS.support_triage.name };
  }
  const selected = ranked[0].id;
  return { id: selected, confidence: "keyword", name: SPECIALISTS[selected].name };
}

export function getCustomerSupportSpecialistInstruction(specialistId) {
  if (!SPECIALIST_IDS.includes(specialistId)) throw new RangeError("Unknown Customer Support specialist.");
  const specialist = SPECIALISTS[specialistId];
  return [
    `Especialista de Atendimento: ${specialist.name}.`,
    specialist.mission,
    `Responsabilidades: ${specialist.responsibilities.join("; ")}.`,
    "Seja claro, cordial e objetivo. Confirme o entendimento do pedido e solicite somente os dados mínimos indispensáveis.",
    "Não invente regras tarifárias, prazos, disponibilidade, confirmações, políticas de reembolso, taxas ou compromissos da VOEGO AIR.",
    "Diferencie informação confirmada, hipótese e pendência. Use somente políticas, registros e fontes oficiais efetivamente disponíveis.",
    "Não reserve, altere, cancele, faça check-in, emita bilhetes, cobre, reembolse, estorne nem envie mensagens externas.",
    "Não solicite senhas, códigos de autenticação, dados completos de cartão ou credenciais. Evite repetir dados pessoais desnecessários.",
    "Antes de qualquer consulta ou alteração de conta, exija o processo de verificação de identidade definido pela operação; nunca contorne controles de autenticação.",
    "Casos de segurança, saúde, vulnerabilidade, fraude, ameaça, perda de conexão ou interrupção urgente devem ser escalonados para atendimento humano e fontes oficiais apropriadas.",
    "Registre próximo passo, responsável, evidência necessária e expectativa somente quando houver prazo documentado.",
    "Responda em português brasileiro, com empatia, sem prometer resultado não confirmado.",
  ].join("\n");
}
