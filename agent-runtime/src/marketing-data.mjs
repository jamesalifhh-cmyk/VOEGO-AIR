const PROVIDERS = new Set(["meta_ads", "google_ads", "manual_import"]);
const METRIC_FIELDS = Object.freeze([
  "spend", "impressions", "clicks", "conversions", "conversionValue",
  "grossRevenue", "refunds", "upsellRevenue", "downsellRevenue", "variableCosts",
]);
const ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

function requiredText(value, field, max = 256) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new TypeError(`${field} must contain 1–${max} characters.`);
  }
  return value.trim();
}

function validDate(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z)?$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new TypeError(`${field} must be an ISO date or UTC timestamp.`);
  }
  const calendarDate = value.slice(0, 10);
  const parsedCalendarDate = new Date(`${calendarDate}T00:00:00Z`);
  if (parsedCalendarDate.toISOString().slice(0, 10) !== calendarDate) {
    throw new TypeError(`${field} must contain a real calendar date.`);
  }
  return value;
}

function validateTimezone(value) {
  const timezone = requiredText(value, "accountTimezone", 80);
  try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }); } catch {
    throw new TypeError("accountTimezone must be a valid IANA timezone.");
  }
  return timezone;
}

function normalizeMetrics(metrics) {
  if (!metrics || typeof metrics !== "object" || Array.isArray(metrics)) throw new TypeError("metrics must be an object.");
  if (Object.keys(metrics).some((key) => !METRIC_FIELDS.includes(key))) throw new TypeError("Unsupported campaign metric field.");
  return Object.freeze(Object.fromEntries(METRIC_FIELDS.map((field) => {
    const value = metrics[field] ?? null;
    if (value !== null && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) {
      throw new TypeError(`metrics.${field} must be null or a finite non-negative number.`);
    }
    return [field, value];
  })));
}

export function normalizeCampaignSnapshot(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Campaign snapshot must be an object.");
  const allowed = new Set([
    "provider", "accountId", "campaignId", "campaignName", "periodStart", "periodEnd",
    "accountTimezone", "currency", "retrievedAt", "attributionWindow", "sourceApiVersion",
    "paginationComplete", "metrics",
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key))) throw new TypeError("Unsupported campaign snapshot field.");
  if (!PROVIDERS.has(input.provider)) throw new RangeError("Unsupported advertising data provider.");
  const accountId = requiredText(input.accountId, "accountId", 128);
  const campaignId = requiredText(input.campaignId, "campaignId", 128);
  if (!ID_PATTERN.test(accountId) || !ID_PATTERN.test(campaignId)) throw new TypeError("Account and campaign identifiers contain unsupported characters.");
  const periodStart = validDate(input.periodStart, "periodStart");
  const periodEnd = validDate(input.periodEnd, "periodEnd");
  if (Date.parse(periodStart) > Date.parse(periodEnd)) throw new RangeError("periodStart must not be after periodEnd.");
  const currency = requiredText(input.currency, "currency", 3);
  if (!CURRENCY_PATTERN.test(currency)) throw new TypeError("currency must be a three-letter uppercase code.");
  if (typeof input.paginationComplete !== "boolean") throw new TypeError("paginationComplete must be a boolean.");
  return Object.freeze({
    provider: input.provider,
    accountId,
    campaignId,
    campaignName: requiredText(input.campaignName, "campaignName"),
    periodStart,
    periodEnd,
    accountTimezone: validateTimezone(input.accountTimezone),
    currency,
    retrievedAt: validDate(input.retrievedAt, "retrievedAt"),
    attributionWindow: input.attributionWindow === undefined || input.attributionWindow === null ? null : requiredText(input.attributionWindow, "attributionWindow", 80),
    sourceApiVersion: input.sourceApiVersion === undefined || input.sourceApiVersion === null ? null : requiredText(input.sourceApiVersion, "sourceApiVersion", 80),
    paginationComplete: input.paginationComplete,
    metrics: normalizeMetrics(input.metrics),
  });
}

export function aggregateCampaignSnapshots(snapshots) {
  if (!Array.isArray(snapshots) || snapshots.length < 1 || snapshots.length > 500) {
    throw new RangeError("Provide between 1 and 500 campaign snapshots.");
  }
  const normalized = snapshots.map(normalizeCampaignSnapshot);
  const first = normalized[0];
  if (new Set(normalized.map((item) => item.campaignId)).size !== normalized.length) {
    throw new RangeError("Duplicate campaign identifiers cannot be aggregated.");
  }
  const sameScope = normalized.every((item) =>
    item.provider === first.provider &&
    item.accountId === first.accountId &&
    item.periodStart === first.periodStart &&
    item.periodEnd === first.periodEnd &&
    item.accountTimezone === first.accountTimezone &&
    item.currency === first.currency &&
    item.attributionWindow === first.attributionWindow &&
    item.sourceApiVersion === first.sourceApiVersion
  );
  if (!sameScope) throw new RangeError("Snapshots must share provider, account, period, timezone, currency, attribution window and API version.");
  const metrics = Object.fromEntries(METRIC_FIELDS.map((field) => {
    const values = normalized.map((item) => item.metrics[field]);
    return [field, values.some((value) => value === null) ? null : values.reduce((sum, value) => sum + value, 0)];
  }));
  return Object.freeze({
    provider: first.provider,
    accountId: first.accountId,
    periodStart: first.periodStart,
    periodEnd: first.periodEnd,
    accountTimezone: first.accountTimezone,
    currency: first.currency,
    attributionWindow: first.attributionWindow,
    sourceApiVersion: first.sourceApiVersion,
    campaignCount: normalized.length,
    paginationComplete: normalized.every((item) => item.paginationComplete),
    metrics: Object.freeze(metrics),
    retrievedAt: normalized.reduce((latest, item) => Date.parse(item.retrievedAt) > Date.parse(latest) ? item.retrievedAt : latest, first.retrievedAt),
  });
}


export function aggregateCampaignSnapshotsByScope(snapshots) {
  if (!Array.isArray(snapshots) || snapshots.length < 1 || snapshots.length > 500) {
    throw new RangeError("Provide between 1 and 500 campaign snapshots.");
  }
  const groups = new Map();
  for (const value of snapshots) {
    const item = normalizeCampaignSnapshot(value);
    const key = JSON.stringify([
      item.provider,
      item.accountId,
      item.periodStart,
      item.periodEnd,
      item.accountTimezone,
      item.currency,
      item.attributionWindow,
      item.sourceApiVersion,
    ]);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return Object.freeze([...groups.values()].map((group) => aggregateCampaignSnapshots(group)));
}


export function calculateSnapshotPerformance(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) ||
      !snapshot.metrics || typeof snapshot.metrics !== "object" || Array.isArray(snapshot.metrics)) {
    throw new TypeError("A normalized campaign snapshot or aggregate is required.");
  }
  if (typeof snapshot.paginationComplete !== "boolean") throw new TypeError("Snapshot paginationComplete must be a boolean.");
  const normalizedMetrics = Object.fromEntries(["spend", "impressions", "clicks", "conversions", "conversionValue"].map((field) => {
    const value = snapshot.metrics[field];
    if (value !== null && value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) {
      throw new TypeError("Snapshot metric " + field + " must be null or a finite non-negative number.");
    }
    return [field, value ?? null];
  }));
  const ratio = (numerator, denominator, multiplier = 1) =>
    numerator !== null && denominator !== null && denominator > 0
      ? (numerator / denominator) * multiplier
      : null;
  const calculated = {
    ctrPercent: ratio(normalizedMetrics.clicks, normalizedMetrics.impressions, 100),
    cpc: ratio(normalizedMetrics.spend, normalizedMetrics.clicks),
    cpm: ratio(normalizedMetrics.spend, normalizedMetrics.impressions, 1000),
    cpa: ratio(normalizedMetrics.spend, normalizedMetrics.conversions),
    roas: ratio(normalizedMetrics.conversionValue, normalizedMetrics.spend),
  };
  const missingMetrics = Object.keys(normalizedMetrics).filter((field) => normalizedMetrics[field] === null);
  return Object.freeze({
    provider: snapshot.provider ?? "unknown",
    accountId: snapshot.accountId ?? null,
    currency: snapshot.currency ?? null,
    periodStart: snapshot.periodStart ?? null,
    periodEnd: snapshot.periodEnd ?? null,
    attributionWindow: snapshot.attributionWindow ?? null,
    sourceApiVersion: snapshot.sourceApiVersion ?? null,
    paginationComplete: snapshot.paginationComplete,
    metrics: Object.freeze(normalizedMetrics),
    calculated: Object.freeze(calculated),
    missingMetrics: Object.freeze(missingMetrics),
    dataQuality: missingMetrics.length === 0 && snapshot.paginationComplete ? "complete" : "partial",
    revenueBasis: "platform_attributed_conversion_value",
    profitabilityAvailable: false,
    note: "ROAS usa valor de conversão atribuído pela plataforma; não representa lucro, receita conciliada nem margem.",
  });
}


export function buildMarketingPerformanceReport(snapshots) {
  const groups = aggregateCampaignSnapshotsByScope(snapshots);
  const scopes = groups.map((group) => calculateSnapshotPerformance(group));
  return Object.freeze({
    status: scopes.every((scope) => scope.dataQuality === "complete") ? "complete" : "partial_data",
    campaignScopes: scopes.length,
    campaignCount: groups.reduce((sum, group) => sum + group.campaignCount, 0),
    scopes: Object.freeze(scopes),
    crossScopeTotalsCombined: false,
    profitabilityAvailable: false,
    limitations: Object.freeze([
      "Escopos de provedores, contas, períodos, moedas e atribuição diferentes não são somados.",
      "ROAS representa valor de conversão atribuído pela plataforma, não lucro nem receita conciliada.",
      "Dados ausentes e paginação incompleta precisam ser resolvidos antes de decisões de escala.",
    ]),
  });
}


export function evaluateCampaignOptimization(snapshot, policy = {}) {
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
    throw new TypeError("An explicit optimization policy is required.");
  }
  const allowed = new Set([
    "minimumConversions", "minimumPeriodDays", "targetCpa", "targetRoas", "maxSpendWithoutConversions",
  ]);
  if (Object.keys(policy).some((key) => !allowed.has(key))) throw new TypeError("Optimization policy contains unsupported fields.");
  if (!Number.isInteger(policy.minimumConversions) || policy.minimumConversions < 1 || policy.minimumConversions > 10_000) {
    throw new RangeError("minimumConversions must be an integer between 1 and 10000.");
  }
  if (!Number.isInteger(policy.minimumPeriodDays) || policy.minimumPeriodDays < 1 || policy.minimumPeriodDays > 90) {
    throw new RangeError("minimumPeriodDays must be an integer between 1 and 90.");
  }
  for (const key of ["targetCpa", "targetRoas", "maxSpendWithoutConversions"]) {
    const value = policy[key];
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) {
      throw new TypeError(key + " must be a finite non-negative number.");
    }
  }
  if (policy.targetCpa === undefined && policy.targetRoas === undefined && policy.maxSpendWithoutConversions === undefined) {
    throw new TypeError("At least one explicit optimization threshold is required.");
  }
  const performance = calculateSnapshotPerformance(snapshot);
  const startMs = Date.parse(performance.periodStart);
  const endMs = Date.parse(performance.periodEnd);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) {
    throw new TypeError("A valid campaign reporting period is required.");
  }
  const periodDays = Math.floor((endMs - startMs) / 86_400_000) + 1;
  const observed = Object.freeze({
    spend: performance.metrics.spend,
    conversions: performance.metrics.conversions,
    cpa: performance.calculated.cpa,
    roas: performance.calculated.roas,
    currency: performance.currency,
    periodDays,
  });
  const base = {
    observed,
    policy: Object.freeze({ ...policy }),
    actionsExecuted: false,
    budgetChangeAuthorized: false,
    campaignMutationAuthorized: false,
  };
  if (performance.dataQuality !== "complete" || periodDays < policy.minimumPeriodDays ||
      performance.metrics.spend === null || performance.metrics.conversions === null) {
    return Object.freeze({
      ...base,
      status: "insufficient_data",
      recommendation: "Aguardar dados completos, paginação finalizada e janela mínima antes de decidir.",
    });
  }
  if (performance.metrics.conversions < policy.minimumConversions &&
      policy.maxSpendWithoutConversions !== undefined &&
      performance.metrics.spend >= policy.maxSpendWithoutConversions) {
    return Object.freeze({
      ...base,
      status: "pause_review",
      recommendation: "Levar a campanha para revisão humana; nenhuma pausa foi executada.",
    });
  }
  if (performance.metrics.conversions < policy.minimumConversions) {
    return Object.freeze({
      ...base,
      status: "insufficient_data",
      recommendation: "A amostra ainda não atingiu o mínimo de conversões configurado.",
    });
  }
  if (policy.targetCpa === undefined || policy.targetRoas === undefined) {
    return Object.freeze({
      ...base,
      status: "review_required",
      recommendation: "Configurar CPA e ROAS-alvo em conjunto antes de avaliar escala.",
    });
  }
  if (performance.calculated.cpa !== null && performance.calculated.roas !== null &&
      performance.calculated.cpa <= policy.targetCpa &&
      performance.calculated.roas >= policy.targetRoas) {
    return Object.freeze({
      ...base,
      status: "scale_candidate",
      recommendation: "Candidata a teste gradual de escala vertical ou horizontal, sujeito à aprovação humana.",
    });
  }
  return Object.freeze({
    ...base,
    status: "hold",
    recommendation: "Manter sem alteração e revisar a hipótese, o criativo e o funil; nenhum orçamento foi alterado.",
  });
}


export function buildMarketingPerformanceReportFromReports(reports) {
  if (!Array.isArray(reports) || reports.length < 1 || reports.length > 4) {
    throw new RangeError("Provide between 1 and 4 complete campaign report scopes.");
  }
  const snapshots = [];
  for (const report of reports) {
    if (!report || typeof report !== "object" || Array.isArray(report)) {
      throw new TypeError("Each campaign report must be an object.");
    }
    const allowedReportKeys = new Set([
      "provider", "accountId", "currency", "accountTimezone", "periodStart",
      "periodEnd", "retrievedAt", "attributionWindow", "sourceApiVersion",
      "paginationComplete", "campaigns", "hasMore", "nextCursor", "nextAfterCampaignId", "returned",
    ]);
    if (Object.keys(report).some((key) => !allowedReportKeys.has(key))) {
      throw new TypeError("Campaign report contains unsupported fields.");
    }
    for (const field of [
      "provider", "accountId", "currency", "accountTimezone", "periodStart",
      "periodEnd", "retrievedAt", "paginationComplete", "campaigns",
    ]) {
      if (!Object.hasOwn(report, field)) throw new TypeError("Campaign report is missing " + field + ".");
    }
    if (report.hasMore !== undefined && typeof report.hasMore !== "boolean") throw new TypeError("hasMore must be a boolean.");
    if (report.returned !== undefined && (!Number.isInteger(report.returned) || report.returned < 0 || report.returned > 40)) throw new TypeError("returned must be an integer between 0 and 40.");
    if (report.nextCursor !== undefined && (typeof report.nextCursor !== "string" || report.nextCursor.length > 2048)) throw new TypeError("nextCursor must be a bounded string.");
    if (report.nextAfterCampaignId !== undefined && (typeof report.nextAfterCampaignId !== "string" || !/^\\d{1,20}$/.test(report.nextAfterCampaignId))) throw new TypeError("nextAfterCampaignId must be a numeric campaign cursor.");
    if (!Array.isArray(report.campaigns) || report.campaigns.length < 1 || report.campaigns.length > 40) {
      throw new RangeError("Each campaign report must contain between 1 and 40 campaigns.");
    }
    for (const campaign of report.campaigns) {
      if (!campaign || typeof campaign !== "object" || Array.isArray(campaign)) {
        throw new TypeError("Each campaign row must be an object.");
      }
      const allowedCampaignKeys = new Set(["campaignId", "campaignName", "metrics", "paginationComplete"]);
      if (Object.keys(campaign).some((key) => !allowedCampaignKeys.has(key))) {
        throw new TypeError("Campaign row contains unsupported fields.");
      }
      for (const field of ["campaignId", "campaignName", "metrics"]) {
        if (!Object.hasOwn(campaign, field)) throw new TypeError("Campaign row is missing " + field + ".");
      }
      if (campaign.paginationComplete !== undefined && typeof campaign.paginationComplete !== "boolean") throw new TypeError("Campaign paginationComplete must be a boolean.");
      snapshots.push(normalizeCampaignSnapshot({
        provider: report.provider,
        accountId: report.accountId,
        currency: report.currency,
        accountTimezone: report.accountTimezone,
        periodStart: report.periodStart,
        periodEnd: report.periodEnd,
        retrievedAt: report.retrievedAt,
        paginationComplete: report.paginationComplete && report.hasMore !== true,
        campaignId: campaign.campaignId,
        campaignName: campaign.campaignName,
        metrics: campaign.metrics,
        ...(typeof report.attributionWindow === "string" ? { attributionWindow: report.attributionWindow } : {}),
        ...(typeof report.sourceApiVersion === "string" ? { sourceApiVersion: report.sourceApiVersion } : {}),
      }));
      if (snapshots.length > 80) throw new RangeError("A performance report is limited to 80 campaign rows.");
    }
  }
  return buildMarketingPerformanceReport(snapshots);
}
