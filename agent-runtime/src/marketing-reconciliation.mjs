const PROVIDERS = new Set(["meta_ads", "google_ads", "manual_import"]);
const STATUSES = new Set(["paid", "partially_refunded", "refunded", "cancelled"]);
const CURRENCIES = /^[A-Z]{3}$/;
const ID = /^[A-Za-z0-9._:-]{1,128}$/;

function date(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(field + " must be a valid YYYY-MM-DD date.");
  }
  const parsed = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new TypeError(field + " must be a real calendar date in YYYY-MM-DD format.");
  }
  return value;
}

function amount(value, field, nullable = false) {
  if (nullable && value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1e15) {
    throw new TypeError(field + " must be a finite non-negative amount.");
  }
  return value;
}

function exactObject(value, fields, required, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(label + " must be an object.");
  if (Object.keys(value).some((key) => !fields.includes(key))) throw new TypeError(label + " contains unsupported fields.");
  if (required.some((key) => !Object.hasOwn(value, key))) throw new TypeError(label + " is missing a required field.");
}

export function buildRevenueReconciliation({ periodStart, periodEnd, orders, platformScopes } = {}) {
  const start = date(periodStart, "periodStart");
  const end = date(periodEnd, "periodEnd");
  if (start > end) throw new RangeError("periodStart must not be after periodEnd.");
  if (!Array.isArray(orders) || orders.length < 1 || orders.length > 1000) {
    throw new RangeError("Provide between 1 and 1000 first-party order records.");
  }
  if (!Array.isArray(platformScopes) || platformScopes.length < 1 || platformScopes.length > 12) {
    throw new RangeError("Provide between 1 and 12 platform attribution scopes.");
  }

  const seenOrders = new Set();
  const commerce = new Map();
  for (const order of orders) {
    exactObject(order,
      ["orderId", "occurredAt", "currency", "status", "grossRevenue", "upsellRevenue", "downsellRevenue", "refunds", "variableCosts"],
      ["orderId", "occurredAt", "currency", "status", "grossRevenue", "upsellRevenue", "downsellRevenue", "refunds", "variableCosts"],
      "order");
    if (typeof order.orderId !== "string" || !ID.test(order.orderId)) throw new TypeError("orderId must be a safe 1–128 character identifier.");
    if (seenOrders.has(order.orderId)) throw new RangeError("Duplicate order IDs cannot be reconciled.");
    seenOrders.add(order.orderId);
    const occurredAt = date(order.occurredAt, "order.occurredAt");
    if (occurredAt < start || occurredAt > end) throw new RangeError("Every order must fall inside the reconciliation period.");
    if (typeof order.currency !== "string" || !CURRENCIES.test(order.currency)) throw new TypeError("order.currency must be a three-letter uppercase code.");
    if (!STATUSES.has(order.status)) throw new RangeError("Unsupported order status.");
    const grossRevenue = amount(order.grossRevenue, "grossRevenue");
    const upsellRevenue = amount(order.upsellRevenue, "upsellRevenue");
    const downsellRevenue = amount(order.downsellRevenue, "downsellRevenue");
    const refunds = amount(order.refunds, "refunds");
    const variableCosts = amount(order.variableCosts, "variableCosts");
    if (order.status === "cancelled" && [grossRevenue, upsellRevenue, downsellRevenue, refunds, variableCosts].some((value) => value !== 0)) {
      throw new RangeError("Cancelled orders must have zero recognized revenue, refunds and variable costs.");
    }
    const current = commerce.get(order.currency) ?? {
      currency: order.currency, orderCount: 0, cancelledOrderCount: 0,
      grossRevenue: 0, upsellRevenue: 0, downsellRevenue: 0, refunds: 0, variableCosts: 0,
    };
    current.orderCount += 1;
    if (order.status === "cancelled") {
      current.cancelledOrderCount += 1;
    } else {
      current.grossRevenue += grossRevenue;
      current.upsellRevenue += upsellRevenue;
      current.downsellRevenue += downsellRevenue;
      current.refunds += refunds;
      current.variableCosts += variableCosts;
    }
    commerce.set(order.currency, current);
  }

  const commerceByCurrency = [...commerce.values()].map((item) => {
    const grossSales = item.grossRevenue + item.upsellRevenue + item.downsellRevenue;
    const netRevenue = grossSales - item.refunds;
    return Object.freeze({
      ...item,
      recognizedOrderCount: item.orderCount - item.cancelledOrderCount,
      grossSales,
      netRevenue,
      contributionBeforeAds: netRevenue - item.variableCosts,
      contributionAvailable: true,
      currency: item.currency,
      dataQuality: item.refunds > grossSales ? "review_required" : "calculated",
    });
  });

  const comparisons = platformScopes.map((scope) => {
    exactObject(scope,
      ["provider", "accountId", "currency", "attributionWindow", "sourceApiVersion", "spend", "conversions", "attributedConversionValue"],
      ["provider", "accountId", "currency", "spend", "conversions", "attributedConversionValue"],
      "platform scope");
    if (!PROVIDERS.has(scope.provider)) throw new RangeError("Unsupported advertising provider.");
    if (typeof scope.accountId !== "string" || !ID.test(scope.accountId)) throw new TypeError("platform accountId must be a safe identifier.");
    if (typeof scope.currency !== "string" || !CURRENCIES.test(scope.currency)) throw new TypeError("platform currency must be a three-letter uppercase code.");
    const spend = amount(scope.spend, "platform spend", true);
    const conversions = amount(scope.conversions, "platform conversions", true);
    const attributedConversionValue = amount(scope.attributedConversionValue, "attributedConversionValue", true);
    const actual = commerceByCurrency.find((item) => item.currency === scope.currency);
    const comparable = actual && attributedConversionValue !== null;
    return Object.freeze({
      provider: scope.provider,
      accountId: scope.accountId,
      currency: scope.currency,
      attributionWindow: scope.attributionWindow ?? null,
      sourceApiVersion: scope.sourceApiVersion ?? null,
      spend,
      conversions,
      attributedConversionValue,
      firstPartyNetRevenue: actual?.netRevenue ?? null,
      attributedMinusFirstParty: comparable ? attributedConversionValue - actual.netRevenue : null,
      attributedToFirstPartyRatio: comparable && actual.netRevenue > 0 ? attributedConversionValue / actual.netRevenue : null,
      comparisonStatus: !actual ? "no_first_party_currency_match" : attributedConversionValue === null ? "attribution_value_missing" : "directional_comparison_only",
      interpretation: "Platform attribution is not additive across providers and is not a financial ledger. Differences may reflect attribution windows, view-through credit, cross-platform overlap, timing and refunds.",
    });
  });

  return Object.freeze({
    status: "reconciled_directionally",
    periodStart: start,
    periodEnd: end,
    firstPartySource: "operator_supplied_order_records",
    orderCount: orders.length,
    currencies: Object.freeze(commerceByCurrency),
    platformComparisons: Object.freeze(comparisons),
    crossCurrencyTotalsCombined: false,
    platformAttributionCombined: false,
    contributionAvailable: true,
    profitabilityAvailable: false,
    safeguards: Object.freeze([
      "First-party order revenue is the financial source of truth in this report; platform conversion value remains attributed media data.",
      "Meta and Google attributed values are never added together or substituted for actual order revenue.",
      "Comparisons are directional and do not prove incremental lift, causal impact or accounting reconciliation.",
      "Currency scopes remain separate; no FX conversion or exchange rate is inferred.",
      "Cancelled orders are excluded from recognized revenue; refunds reduce net revenue.",
      "Contribution before advertising is not net profit; taxes, fixed overhead and other unprovided costs are excluded.",
      "Refunds exceeding gross sales in a currency scope are flagged for manual review.",
    ]),
  });
}
