const TOKEN_FIELDS = Object.freeze([
  "input_tokens",
  "output_tokens",
  "cache_creation_input_tokens",
  "cache_read_input_tokens",
]);
const MAX_RATE_PER_MILLION = 1_000_000;

function validateUsage(usage) {
  if (!usage || typeof usage !== "object" || Array.isArray(usage)) {
    throw new TypeError("Token usage must be an object.");
  }
  const normalized = {};
  for (const [field, value] of Object.entries(usage)) {
    if (!TOKEN_FIELDS.includes(field)) continue;
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`Usage field ${field} must be a non-negative safe integer.`);
    }
    normalized[field] = value;
  }
  return normalized;
}

function validatePricing(pricing, usage) {
  if (!pricing || typeof pricing !== "object" || Array.isArray(pricing)) {
    throw new TypeError("Explicit model pricing is required.");
  }
  const allowed = new Set(TOKEN_FIELDS);
  if (Object.keys(pricing).some((key) => !allowed.has(key))) {
    throw new TypeError("Pricing contains an unsupported token field.");
  }
  const rates = {};
  for (const [field, rate] of Object.entries(pricing)) {
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > MAX_RATE_PER_MILLION) {
      throw new RangeError(`Pricing for ${field} must be between 0 and ${MAX_RATE_PER_MILLION} USD per million tokens.`);
    }
    rates[field] = rate;
  }
  for (const field of Object.keys(usage)) {
    if (usage[field] === 0) continue;
    const rate = rates[field];
    if (rate === undefined) return { missingRate: field };
  }
  return { rates };
}

/**
 * Estimates cost using operator-supplied, model-specific USD rates per million tokens.
 * No provider prices are embedded in the runtime; missing rates produce an unavailable result.
 */
export function estimateModelCost({ usage, pricing, model } = {}) {
  const normalizedUsage = validateUsage(usage);
  const validatedPricing = validatePricing(pricing, normalizedUsage);
  if (validatedPricing.missingRate) {
    return Object.freeze({
      status: "unavailable",
      currency: "USD",
      reason: "missing_rate",
      missingField: validatedPricing.missingRate,
    });
  }

  const breakdown = {};
  let totalUsd = 0;
  for (const [field, tokens] of Object.entries(normalizedUsage)) {
    const rate = validatedPricing.rates[field] ?? 0;
    const costUsd = (tokens / 1_000_000) * rate;
    breakdown[field] = Object.freeze({ tokens, rateUsdPerMillion: rate, costUsd });
    totalUsd += costUsd;
  }
  return Object.freeze({
    status: "estimated",
    currency: "USD",
    ...(typeof model === "string" && /^[A-Za-z0-9._-]{1,80}$/.test(model) ? { model } : {}),
    totalUsd: Number(totalUsd.toFixed(10)),
    breakdown: Object.freeze(breakdown),
    pricingSource: "operator_configuration",
  });
}
