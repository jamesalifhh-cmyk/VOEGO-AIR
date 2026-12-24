import { resolveDepartmentSpecialist } from "./specialist-registry.mjs";

const MAX_REQUEST_LENGTH = 5_000;
const URGENCY_LEVELS = Object.freeze(["normal", "high", "critical"]);

const RULES = Object.freeze([
  {
    id: "travel_disruption",
    patterns: [/voo.{0,20}cancelad/i, /voo.{0,20}atrasad/i, /perdi.{0,20}conex[aã]o/i, /bagagem.{0,20}extraviad/i, /interrup[cç][aã]o.{0,20}viagem/i],
    urgency: "high",
    steps: [
      { department: "customer_support", specialistId: "disruption_support", purpose: "triagem e orientação de interrupção de viagem" },
      { department: "travel", specialistId: "travel_risk_analyst", purpose: "avaliação de contingência e alternativas verificáveis" },
    ],
  },
  {
    id: "booking_support",
    patterns: [/reserva/i, /reservar/i, /localizador/i, /confirmar.{0,20}hotel/i, /confirmar.{0,20}voo/i],
    urgency: "normal",
    steps: [
      { department: "customer_support", specialistId: "booking_support", purpose: "orientação sobre processo e requisitos de reserva" },
      { department: "travel", specialistId: "transport_analyst", purpose: "análise de opções de transporte, sem presumir disponibilidade" },
    ],
  },
  {
    id: "change_or_cancel",
    patterns: [/remarcar/i, /alterar.{0,20}(voo|reserva|data)/i, /cancelar/i, /cancelamento/i],
    urgency: "normal",
    steps: [
      { department: "customer_support", specialistId: "changes_cancellations", purpose: "análise de condições e documentação para alteração ou cancelamento" },
    ],
  },
  {
    id: "refund_or_payment",
    patterns: [/reembolso/i, /estorno/i, /cobran[cç]a/i, /pagamento/i, /pix/i, /cart[aã]o/i],
    urgency: "normal",
    steps: [
      { department: "customer_support", specialistId: "refunds_billing", purpose: "triagem de cobrança, pagamento ou reembolso" },
      { department: "finance", specialistId: "financial_controller", purpose: "conferência financeira com dados e evidências autorizados" },
    ],
  },
  {
    id: "travel_planning",
    patterns: [/roteiro/i, /planejar.{0,20}viagem/i, /destino/i, /passeio/i, /turismo/i, /onde viajar/i],
    urgency: "normal",
    steps: [
      { department: "travel", specialistId: "destination_researcher", purpose: "pesquisa e planejamento de viagem" },
    ],
  },
]);

function validateRequest(request) {
  if (typeof request !== "string" || !request.trim()) {
    throw new TypeError("A non-empty service request is required.");
  }
  if (request.length > MAX_REQUEST_LENGTH) {
    throw new RangeError("Service requests are limited to 5000 characters.");
  }
  return request.trim();
}

function detectRule(request) {
  const matches = RULES.filter((rule) => rule.patterns.some((pattern) => pattern.test(request)));
  return matches.length === 1 ? matches[0] : undefined;
}

export function createServiceCasePlan({ request, urgency } = {}) {
  const normalizedRequest = validateRequest(request);
  if (urgency !== undefined && !URGENCY_LEVELS.includes(urgency)) {
    throw new RangeError("Urgency must be normal, high or critical.");
  }

  const rule = detectRule(normalizedRequest);
  const steps = rule
    ? rule.steps
    : [{ department: "customer_support", specialistId: "support_triage", purpose: "classificação inicial e coleta mínima de contexto" }];
  const emergencySignal = /emerg[eê]ncia|risco imediato|amea[cç]a|perigo imediato|preciso de socorro/i.test(normalizedRequest);
  const effectiveUrgency = emergencySignal
    ? (urgency === "critical" ? "critical" : "high")
    : urgency ?? rule?.urgency ?? "normal";

  const plannedSteps = steps.map((step, index) => {
    const specialist = resolveDepartmentSpecialist(
      step.department,
      step.purpose,
      step.specialistId,
    );
    return Object.freeze({
      index: index + 1,
      department: step.department,
      specialistId: specialist.id,
      purpose: step.purpose,
      approvalRequiredBeforeExternalAction: true,
    });
  });

  return Object.freeze({
    status: "plan_ready",
    caseType: rule?.id ?? "general_or_ambiguous",
    urgency: effectiveUrgency,
    requiresHumanTriage: effectiveUrgency !== "normal" || emergencySignal || !rule,
    steps: Object.freeze(plannedSteps),
    externalActionsAuthorized: false,
    bookingOrPaymentAuthorized: false,
    customerMessagesAuthorized: false,
    sourceRequestStored: false,
  });
}

export function listServiceCaseRules() {
  return RULES.map((rule) => ({
    id: rule.id,
    departments: rule.steps.map((step) => step.department),
    specialists: rule.steps.map((step) => step.specialistId),
    urgency: rule.urgency,
  }));
}
